'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const storage = require('../storage');

const ROOT = path.join(storage.DATA_ROOT, 'resumable-uploads');
const FINAL_ROOT = path.join(storage.DATA_ROOT, 'shared-inputs');
const MAX_AGE_MS = 48 * 60 * 60 * 1000;
function safe(v){return String(v||'').replace(/[^a-z0-9._-]/gi,'_').slice(0,180)}
function ownerDir(owner){return path.join(ROOT,safe(owner||'anonymous'))}
function sessionDir(owner,id){return path.join(ownerDir(owner),safe(id))}
function metaPath(owner,id){return path.join(sessionDir(owner,id),'meta.json')}
function readMeta(owner,id){try{return JSON.parse(fs.readFileSync(metaPath(owner,id),'utf8'))}catch(_){return null}}
function writeMeta(owner,id,meta){const dir=sessionDir(owner,id);fs.mkdirSync(dir,{recursive:true});const p=metaPath(owner,id),t=p+'.tmp';fs.writeFileSync(t,JSON.stringify(meta,null,2));fs.renameSync(t,p)}
function safeList(dir){try{return fs.readdirSync(dir)}catch(_){return[]}}
function normalizeHash(v){const s=String(v||'').trim().toLowerCase();return /^[a-f0-9]{64}$/.test(s)?s:''}
function fileSha256(file){const h=crypto.createHash('sha256'),fd=fs.openSync(file,'r');const buf=Buffer.allocUnsafe(1024*1024);try{let n=0;do{n=fs.readSync(fd,buf,0,buf.length,null);if(n)h.update(buf.subarray(0,n));}while(n)}finally{fs.closeSync(fd)}return h.digest('hex')}
function findByFingerprint(owner,{sha256,size}={}){
  const hash=normalizeHash(sha256); if(!hash)return null;
  for(const id of safeList(ownerDir(owner))){const m=readMeta(owner,id);if(!m||m.status==='cancelled')continue;if(normalizeHash(m.sha256)!==hash||Number(m.size)!==Number(size))continue;const age=Date.now()-Number(m.updatedAt||m.createdAt||0);if(age>MAX_AGE_MS)continue;if(m.status==='complete'&&m.finalPath&&!fs.existsSync(m.finalPath))continue;return m;}
  return null;
}
function create(owner,{name,size,mime,chunkSize,sha256,fingerprint}={}){
  fs.mkdirSync(ROOT,{recursive:true});fs.mkdirSync(FINAL_ROOT,{recursive:true});
  const maxBytes=Math.max(50,Number(process.env.QTB_RESUMABLE_MAX_MB||4096))*1024*1024;
  const total=Math.max(0,Number(size)||0); if(!total||total>maxBytes) throw new Error('Kích thước upload không hợp lệ hoặc vượt giới hạn.');
  const hash=normalizeHash(sha256||fingerprint);
  const previous=findByFingerprint(owner,{sha256:hash,size:total}); if(previous)return {...previous,resumed:true,deduped:previous.status==='complete'};
  const cs=Math.max(1024*1024,Math.min(32*1024*1024,Number(chunkSize)||8*1024*1024));
  const id='up_'+crypto.randomBytes(12).toString('hex');
  const meta={id,ownerId:String(owner),name:safe(name||'upload.bin'),mime:String(mime||'application/octet-stream').slice(0,120),size:total,sha256:hash||null,chunkSize:cs,totalChunks:Math.ceil(total/cs),received:[],chunkBytes:{},chunkHashes:{},receivedBytes:0,createdAt:Date.now(),updatedAt:Date.now(),status:'uploading'};
  writeMeta(owner,id,meta); return meta;
}
function chunkPath(owner,id,index){return path.join(sessionDir(owner,id),`chunk-${String(index).padStart(6,'0')}.part`)}
function expectedChunkBytes(meta,index){return index===meta.totalChunks-1?(meta.size-meta.chunkSize*(meta.totalChunks-1)):meta.chunkSize}
function markChunk(owner,id,index,bytes,sha256=''){
  const meta=readMeta(owner,id);if(!meta)throw new Error('Upload session không tồn tại.');if(meta.status==='cancelled')throw new Error('Upload session đã bị hủy.');if(index<0||index>=meta.totalChunks)throw new Error('Chunk index không hợp lệ.');
  const expected=expectedChunkBytes(meta,index);if(Number(bytes)!==Number(expected))throw new Error('Kích thước chunk không khớp.');
  const set=new Set(meta.received||[]);const existed=set.has(index);set.add(index);meta.received=[...set].sort((a,b)=>a-b);meta.chunkBytes=meta.chunkBytes&&typeof meta.chunkBytes==='object'?meta.chunkBytes:{};meta.chunkHashes=meta.chunkHashes&&typeof meta.chunkHashes==='object'?meta.chunkHashes:{};meta.chunkBytes[index]=Number(bytes);const h=normalizeHash(sha256);if(h)meta.chunkHashes[index]=h;meta.updatedAt=Date.now();meta.receivedBytes=Object.values(meta.chunkBytes).reduce((a,b)=>a+Math.max(0,Number(b)||0),0);writeMeta(owner,id,meta);return {...meta,replayed:existed};
}
function complete(owner,id){
  const meta=readMeta(owner,id);if(!meta)throw new Error('Upload session không tồn tại.');if(meta.status==='cancelled')throw new Error('Upload session đã bị hủy.');
  if(meta.status==='complete'&&meta.finalPath&&fs.existsSync(meta.finalPath))return {...meta,replayed:true};
  if((meta.received||[]).length!==meta.totalChunks)throw new Error('Upload chưa đủ chunk.');
  const ext=path.extname(meta.name||'').toLowerCase().slice(0,12)||'.bin'; const od=path.join(FINAL_ROOT,safe(owner));fs.mkdirSync(od,{recursive:true});const final=path.join(od,`${id}${ext}`);const tmp=final+'.assembling';const fd=fs.openSync(tmp,'w');let total=0;
  try{for(let i=0;i<meta.totalChunks;i++){const cp=chunkPath(owner,id,i);if(!fs.existsSync(cp))throw new Error(`Thiếu chunk ${i}.`);const b=fs.readFileSync(cp);const expected=expectedChunkBytes(meta,i);if(b.length!==expected)throw new Error(`Chunk ${i} sai kích thước.`);const declared=normalizeHash(meta.chunkHashes&&meta.chunkHashes[i]);if(declared){const actual=crypto.createHash('sha256').update(b).digest('hex');if(actual!==declared)throw new Error(`Checksum chunk ${i} không khớp.`);}fs.writeSync(fd,b);total+=b.length;}}finally{fs.closeSync(fd)}
  if(total!==Number(meta.size)){try{fs.unlinkSync(tmp)}catch(_){}throw new Error('Kích thước file sau ghép không khớp.');}
  const declaredFileHash=normalizeHash(meta.sha256);let actualFileHash=null;if(declaredFileHash){actualFileHash=fileSha256(tmp);if(actualFileHash!==declaredFileHash){try{fs.unlinkSync(tmp)}catch(_){}throw new Error('Checksum file hoàn chỉnh không khớp.');}}
  fs.renameSync(tmp,final);meta.status='complete';meta.completedAt=Date.now();meta.updatedAt=Date.now();meta.finalPath=final;meta.ref=`shared:${id}`;meta.verifiedSha256=actualFileHash||declaredFileHash||null;writeMeta(owner,id,meta);return meta;
}
function resolve(owner,ref){const id=String(ref||'').replace(/^shared:/,'');const meta=readMeta(owner,id);if(!meta||meta.status!=='complete'||!meta.finalPath||!fs.existsSync(meta.finalPath))return null;return {path:meta.finalPath,uploaded:false,shared:true,ref:meta.ref,meta}}
function status(owner,id){return readMeta(owner,id)}
function cancel(owner,id){const meta=readMeta(owner,id);if(!meta)return null;if(meta.status==='complete')return {...meta,protected:true};meta.status='cancelled';meta.cancelledAt=Date.now();meta.updatedAt=Date.now();writeMeta(owner,id,meta);try{fs.rmSync(sessionDir(owner,id),{recursive:true,force:true})}catch(_){}return {...meta,status:'cancelled',cancelledAt:Date.now()}}
function purge(){const cutoff=Date.now()-MAX_AGE_MS;let removed=0;for(const owner of safeList(ROOT)){for(const id of safeList(path.join(ROOT,owner))){const m=readMeta(owner,id);const ts=Number(m?.completedAt||m?.updatedAt||m?.createdAt||0);if(ts&&ts<cutoff){try{if(m?.finalPath)fs.rmSync(m.finalPath,{force:true});fs.rmSync(path.join(ROOT,owner,id),{recursive:true,force:true});removed++}catch(_){}}}}return removed}
function stats(owner){let sessions=0,complete=0,uploading=0,bytes=0;for(const id of safeList(ownerDir(owner))){const m=readMeta(owner,id);if(!m)continue;sessions++;if(m.status==='complete')complete++;else if(m.status==='uploading')uploading++;bytes+=Number(m.receivedBytes||0);}return{sessions,complete,uploading,receivedBytes:bytes}}
module.exports={ROOT,FINAL_ROOT,MAX_AGE_MS,create,readMeta,writeMeta,chunkPath,expectedChunkBytes,markChunk,complete,resolve,status,cancel,purge,stats,findByFingerprint,_test:{normalizeHash,fileSha256}};
