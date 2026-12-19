'use strict';
const fs=require('fs'); const path=require('path'); const crypto=require('crypto');
const storage=require('../storage'); const pkg=require('../../package.json'); const backup=require('./backup-manager');
const ROOT=path.join(storage.DATA_ROOT,'disaster-recovery');
const SAFE_ENV=['NODE_ENV','APP_BASE_URL','DATA_BACKEND','QTB_NODE_ROLE','QTB_MEDIA_WORKER_URL','QTB_SMART_CONCURRENCY','QTB_WORKER_CPU_UTILIZATION','QTB_WORKER_RESERVE_CORES','QTB_WORKER_RESERVE_MEMORY_MB','QTB_MEDIA_MEMORY_PER_JOB_MB','QTB_VIETSUB_MEMORY_PER_JOB_MB','QTB_MEDIA_QUEUE_MAX','QTB_DOWNLOAD_QUEUE_MAX','BACKUP_RETENTION_DAYS'];
function sha(p){const h=crypto.createHash('sha256');h.update(fs.readFileSync(p));return h.digest('hex');}
function stamp(){return new Date().toISOString().replace(/[:.]/g,'-');}
function safeDir(name){const n=path.basename(String(name||''));if(!/^dr-[0-9TZ-]+$/.test(n))throw new Error('Tên DR snapshot không hợp lệ.');return n;}
function create({reason='manual'}={}){
 fs.mkdirSync(ROOT,{recursive:true}); if(!fs.existsSync(storage.DB_FILE)) require('../data/db').readDB(); const check=backup.integrityCheck(); if(!check.ok)throw new Error('DB lỗi, không tạo DR snapshot.');
 const name='dr-'+stamp(); const dir=path.join(ROOT,name); fs.mkdirSync(dir,{recursive:false}); const db=path.join(dir,'database.json'); fs.copyFileSync(storage.DB_FILE,db);
 const env={}; for(const k of SAFE_ENV) if(process.env[k]!=null) env[k]=String(process.env[k]);
 const manifest={schema:1,name,createdAt:new Date().toISOString(),reason:String(reason).slice(0,120),version:pkg.version,nodeRole:process.env.QTB_NODE_ROLE||'all',db:{bytes:fs.statSync(db).size,sha256:sha(db)},safeConfig:env,notes:['Secrets/API keys are intentionally NOT stored. Restore them from your secret manager.','Video/output blobs are excluded; 48h retention remains authoritative.']};
 fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2)); prune(); return manifest;
}
function list(limit=30){fs.mkdirSync(ROOT,{recursive:true});return fs.readdirSync(ROOT,{withFileTypes:true}).filter(x=>x.isDirectory()&&/^dr-/.test(x.name)).map(x=>{try{return JSON.parse(fs.readFileSync(path.join(ROOT,x.name,'manifest.json'),'utf8'))}catch{return{name:x.name,invalid:true}}}).sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,Math.max(1,Math.min(100,Number(limit)||30)));}
function prune(){const keep=Math.max(3,Math.min(60,Number(process.env.QTB_DR_BACKUP_RETENTION||14)||14));for(const x of list(1000).slice(keep)){try{fs.rmSync(path.join(ROOT,x.name),{recursive:true,force:true})}catch{}}}
function verify(name){name=safeDir(name);const dir=path.join(ROOT,name),mp=path.join(dir,'manifest.json'),db=path.join(dir,'database.json');if(!fs.existsSync(mp)||!fs.existsSync(db))return{ok:false,error:'Snapshot thiếu file.'};const m=JSON.parse(fs.readFileSync(mp,'utf8'));const check=backup.integrityCheck(db);const digest=sha(db);return{ok:check.ok&&digest===m.db?.sha256,manifest:m,dbCheck:check,sha256:digest};}
function restore(name,{confirmation=''}={}){if(require('./single-writer-lock').inspect(storage.DATA_ROOT))throw Error('Dừng ứng dụng trước khi phục hồi. Dùng quy trình snapshot đầy đủ vào thư mục trống trong hướng dẫn 1.0.24.');if(confirmation!=='RESTORE-DR')throw new Error('Cần confirmation=RESTORE-DR.');const v=verify(name);if(!v.ok)throw new Error('DR snapshot không hợp lệ.');const safety=create({reason:'pre-dr-restore'});const src=path.join(ROOT,safeDir(name),'database.json'),tmp=storage.DB_FILE+'.dr.tmp';fs.copyFileSync(src,tmp);fs.renameSync(tmp,storage.DB_FILE);return{restored:name,safetySnapshot:safety.name,version:v.manifest.version};}
module.exports={ROOT,create,list,verify,restore,prune};
