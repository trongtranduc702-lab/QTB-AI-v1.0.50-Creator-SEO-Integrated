'use strict';
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const os=require('os');
const {DATA_ROOT,OUTPUTS_DIR}=require('../storage');
const objectStorage=require('./object-storage');

const ROOT=path.join(DATA_ROOT,'creator-v500');
const CHECKPOINTS=path.join(ROOT,'checkpoints');
const DIAGNOSTICS=path.join(ROOT,'diagnostics');
for(const dir of [ROOT,CHECKPOINTS,DIAGNOSTICS]) fs.mkdirSync(dir,{recursive:true});

function safeProjectId(v){const s=String(v||'').trim();return /^[a-zA-Z0-9_-]{6,100}$/.test(s)?s:''}
function jsonWrite(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=`${file}.${process.pid}.${Date.now()}.tmp`;fs.writeFileSync(tmp,JSON.stringify(value,null,2),'utf8');fs.renameSync(tmp,file)}
function cpDir(projectId){const id=safeProjectId(projectId);return id?path.join(CHECKPOINTS,id):''}
function fingerprint(value){return crypto.createHash('sha256').update(JSON.stringify(value||{})).digest('hex')}
function checkpoint(projectId,snapshot,label='Checkpoint'){
  const id=safeProjectId(projectId); if(!id) throw new Error('Project ID không hợp lệ.');
  const serialized=JSON.stringify(snapshot||{}); if(Buffer.byteLength(serialized,'utf8')>3*1024*1024) throw new Error('Checkpoint quá lớn.');
  const dir=cpDir(id);fs.mkdirSync(dir,{recursive:true});
  const createdAt=Date.now();const checkpointId=`${createdAt}-${crypto.randomBytes(4).toString('hex')}`;
  const record={checkpointId,projectId:id,label:String(label||'Checkpoint').slice(0,120),createdAt,fingerprint:fingerprint(snapshot),snapshot};
  jsonWrite(path.join(dir,`${checkpointId}.json`),record);
  const files=fs.readdirSync(dir).filter(x=>x.endsWith('.json')).sort().reverse();
  for(const old of files.slice(30)) fs.rmSync(path.join(dir,old),{force:true});
  return {...record,snapshot:undefined};
}
function listCheckpoints(projectId){const dir=cpDir(projectId);if(!dir||!fs.existsSync(dir))return[];const rows=[];for(const name of fs.readdirSync(dir)){if(!name.endsWith('.json'))continue;try{const x=JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));rows.push({checkpointId:x.checkpointId,projectId:x.projectId,label:x.label,createdAt:x.createdAt,fingerprint:x.fingerprint})}catch(_){}}return rows.sort((a,b)=>b.createdAt-a.createdAt)}
function readCheckpoint(projectId,checkpointId){const dir=cpDir(projectId);const clean=String(checkpointId||'');if(!dir||!/^[0-9]+-[a-f0-9]{8}$/i.test(clean))return null;const file=path.join(dir,`${clean}.json`);if(!fs.existsSync(file))return null;try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch(_){return null}}
function dirBytes(dir){let total=0;if(!fs.existsSync(dir))return 0;const stack=[dir];while(stack.length){const d=stack.pop();for(const ent of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,ent.name);try{if(ent.isDirectory())stack.push(p);else if(ent.isFile())total+=fs.statSync(p).size}catch(_){}}}return total}
function smartRenderStatus(){const cache=path.join(DATA_ROOT,'video60-scene-cache');let files=0;try{files=fs.readdirSync(cache).filter(x=>x.endsWith('.mp4')).length}catch(_){}return{sceneCacheFiles:files,sceneCacheBytes:dirBytes(cache),enabled:true,mode:'fingerprint-cache'}}
function cloudStatus(){
  const storage=objectStorage.status();
  const queueDriver=String(process.env.QTB_RENDER_QUEUE_DRIVER||'local').trim().toLowerCase();
  const redisUrl=String(process.env.UPSTASH_REDIS_REST_URL||process.env.REDIS_URL||'').trim();
  const redisToken=String(process.env.UPSTASH_REDIS_REST_TOKEN||'').trim();
  const distributed=queueDriver!=='local';
  const queueReady=!distributed || Boolean(redisUrl && (redisToken || queueDriver==='redis'));
  return {queue:{driver:queueDriver,distributed,ready:queueReady,configured:Boolean(redisUrl)},objectStorage:storage,externalWorker:{enabled:String(process.env.QTB_EXTERNAL_RENDER_WORKER||'0')==='1',heartbeatSeconds:Number(process.env.QTB_WORKER_HEARTBEAT_SECONDS||15)}};
}
function health(){
  const mem=process.memoryUsage();let disk=null;try{if(typeof fs.statfsSync==='function'){const s=fs.statfsSync(DATA_ROOT);const block=Number(s.bsize||0);const total=Number(s.blocks||0)*block;const free=Number(s.bavail||s.bfree||0)*block;disk={totalBytes:total,freeBytes:free,usedPct:total?Math.round((1-free/total)*1000)/10:0}}}catch(_){}
  const cloud=cloudStatus();const smart=smartRenderStatus();const warnings=[];
  if(!cloud.queue.ready)warnings.push('Distributed queue đã bật nhưng thiếu cấu hình Redis/Upstash.');
  if(!cloud.objectStorage.ready)warnings.push(`Object storage thiếu: ${(cloud.objectStorage.missing||[]).join(', ')}`);
  if(disk&&disk.freeBytes<3*1024*1024*1024)warnings.push('Dung lượng trống dưới 3 GB.');
  return{version:'5.00.0',healthy:warnings.length===0,checkedAt:Date.now(),node:process.version,platform:process.platform,cpus:os.cpus()?.length||1,memory:{rssBytes:mem.rss,freeBytes:os.freemem(),totalBytes:os.totalmem()},disk,smartRender:smart,cloud,warnings};
}
function diagnostics(extra={}){const report={createdAt:Date.now(),version:'5.00.0',health:health(),env:{nodeEnv:process.env.NODE_ENV||'development',dataDir:DATA_ROOT,outputsDir:OUTPUTS_DIR,queueDriver:process.env.QTB_RENDER_QUEUE_DRIVER||'local',objectStorageDriver:process.env.OBJECT_STORAGE_DRIVER||'local'},extra};const id=`diag-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;const file=path.join(DIAGNOSTICS,`${id}.json`);jsonWrite(file,report);return{id,file,report}}
function mediaPlan({scenes=[],assets=[]}={}){
  const toks=s=>new Set(String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(x=>x.length>2));
  const assetRows=Array.isArray(assets)?assets:[];
  const plan=(Array.isArray(scenes)?scenes:[]).map((scene,index)=>{const query=String(scene.assetQuery||scene.caption||scene.narration||'').trim();const q=toks(query);let best=null,bestScore=0;for(const a of assetRows){const text=toks(`${a.name||''} ${a.query||''} ${a.tags||''}`);let score=0;for(const t of q)if(text.has(t))score++;if(score>bestScore){bestScore=score;best=a}}return{sceneIndex:index,query,assetId:best?.id||scene.assetId||null,score:bestScore,needsAsset:!best&&!scene.assetId,visualPrompt:`B-roll ${query}`.slice(0,220)};});return{scenes:plan,missing:plan.filter(x=>x.needsAsset).length,assigned:plan.filter(x=>x.assetId).length}}
module.exports={checkpoint,listCheckpoints,readCheckpoint,health,diagnostics,mediaPlan,smartRenderStatus,cloudStatus};
