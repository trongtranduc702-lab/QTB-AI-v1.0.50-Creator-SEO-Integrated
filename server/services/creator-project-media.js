'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {validateUploadedFile,safeMediaMime}=require('./upload-security');
const validProject=id=>/^[a-zA-Z0-9_-]{6,100}$/.test(String(id||''));
const validAsset=id=>/^[a-f0-9]{24}$/.test(String(id||''));
function fail(message,status=400){const e=Error(message);e.status=status;throw e}
function createStore({root,maxBytes=12*1024**3,maxCount=120,maxTotalBytes=100*1024**3}={}){
 fs.mkdirSync(root,{recursive:true});let chain=Promise.resolve(),waiting=0;
 const dir=id=>{if(!validProject(id))fail('Project ID không hợp lệ.');return path.join(root,id)};
 const file=(id,aid)=>{if(!validAsset(aid))fail('Media ID không hợp lệ.');return path.join(dir(id),aid+'.json')};
 function read(id,aid){try{const m=JSON.parse(fs.readFileSync(file(id,aid)));if(m.id!==aid||m.projectId!==id||!fs.existsSync(path.join(dir(id),aid+'.bin')))return null;return {...m,path:path.join(dir(id),aid+'.bin')}}catch(_){return null}}
 function list(id){try{return fs.readdirSync(dir(id)).filter(n=>/^[a-f0-9]{24}\.json$/.test(n)).map(n=>read(id,n.slice(0,-5))).filter(Boolean)}catch(_){return []}}
 function publicRecord(m){return {id:m.id,name:m.name,mime:m.mime,size:m.size,hash:m.hash,lastModified:m.lastModified}}
 function totals(){return fs.readdirSync(root).filter(validProject).reduce((sum,id)=>sum+list(id).reduce((n,m)=>n+m.size,0),0)}
 function atomic(id,m){const p=file(id,m.id);fs.writeFileSync(p+'.tmp',JSON.stringify(m));fs.renameSync(p+'.tmp',p)}
 async function ingest(id,source,{guard=()=>{},name,lastModified,allowAudio=false}={}){
  if(waiting>=8)fail('Hàng đợi lưu tệp đang đầy. Thử Lưu lại sau.',429);waiting++;
  const work=chain.then(async()=>{
   guard();dir(id);const f={path:source.path,originalname:name||source.name,mimetype:source.mime};
   if(!validateUploadedFile(f,allowAudio?['image','video','audio']:['image','video']))fail('Chỉ lưu ảnh hoặc video hợp lệ.');
   const size=fs.statSync(source.path).size;if(!size||size>4*1024**3)fail('Tệp vượt giới hạn 4 GB.',413);
   const h=crypto.createHash('sha256');for await(const part of fs.createReadStream(source.path))h.update(part);const hash=h.digest('hex');
   guard();const items=list(id),duplicate=items.find(m=>m.hash===hash&&m.size===size);if(duplicate)return publicRecord({...duplicate,name:String(name||source.name||duplicate.name).slice(0,180),lastModified:Number(lastModified)||0});
   if(items.length>=maxCount||items.reduce((n,m)=>n+m.size,0)+size>maxBytes||totals()+size>maxTotalBytes)fail('Kho tệp dự án đã đạt giới hạn. Sao lưu rồi xóa dự án không dùng hoặc tăng hạn mức trên máy chủ.',413);
   const aid=crypto.randomBytes(12).toString('hex'),folder=dir(id),target=path.join(folder,aid+'.bin');fs.mkdirSync(folder,{recursive:true});
   try{try{fs.linkSync(source.path,target)}catch(e){if(!['EXDEV','EPERM','ENOTSUP','EACCES'].includes(e.code))throw e;fs.copyFileSync(source.path,target,fs.constants.COPYFILE_EXCL)}
    const m={id:aid,projectId:id,name:String(name||source.name||'media').replace(/[\r\n]/g,' ').slice(0,180),mime:safeMediaMime(source.path),size,hash,lastModified:Number(lastModified)||0,createdAt:Date.now()};atomic(id,m);return publicRecord(m);
   }catch(e){fs.rmSync(target,{force:true});throw e}
  });chain=work.catch(()=>{});try{return await work}finally{waiting--}
 }
 function validate(id,manifest){
  if(manifest==null)return null;if(typeof manifest!=='object'||Array.isArray(manifest))fail('Danh sách tệp dự án không hợp lệ.');
  const out={version:1,source:null,reference:null,quick:null,renderSource:null,media:[]};
  function item(raw,video=false){if(raw==null)return null;if(!validAsset(raw.id))fail('Media ID không hợp lệ.');const m=read(id,raw.id);if(!m)fail('Tệp dự án bị thiếu. Lưu lại tệp trước khi đồng bộ.',409);if(video&&!m.mime.startsWith('video/'))fail('Nguồn phải là video.');return {...publicRecord(m),name:String(raw.name||m.name).replace(/[\r\n]/g,' ').slice(0,180),lastModified:Number(raw.lastModified)||0}}
  for(const slot of ['source','reference','quick','renderSource'])out[slot]=item(manifest[slot],['source','reference','renderSource'].includes(slot));
  if(!Array.isArray(manifest.media)||manifest.media.length>20)fail('Tối đa 20 tệp B-roll.');out.media=manifest.media.map(m=>{if(!m)fail('Thiếu tệp B-roll.');return item(m)});return out;
 }
 function remove(id){fs.rmSync(dir(id),{recursive:true,force:true})}
 function duplicate(from,to){const items=list(from),bytes=items.reduce((n,m)=>n+m.size,0);if(totals()+bytes>maxTotalBytes)fail('Kho tệp máy chủ đã đầy.',413);if(fs.existsSync(dir(to)))fail('Dự án đích đã tồn tại.',409);fs.mkdirSync(dir(to),{recursive:true});try{for(const m of items){const target=path.join(dir(to),m.id+'.bin');try{fs.linkSync(m.path,target)}catch(_){fs.copyFileSync(m.path,target)}const {path:ignored,...metadata}=m;atomic(to,{...metadata,projectId:to})}}catch(e){remove(to);throw e}}
 return {ingest,read,list,validate,duplicate,remove,publicRecord,limits:{maxBytes,maxCount,maxTotalBytes}};
}
let singleton;function getStore(){return singleton||(singleton=createStore({root:path.join(require('../storage').DATA_ROOT,'creator-project-media')}))}
module.exports={createStore,getStore,validProject,validAsset};
