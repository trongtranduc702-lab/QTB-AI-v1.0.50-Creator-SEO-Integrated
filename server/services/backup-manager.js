'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const storage = require('../storage');

const BACKUP_DIR = path.join(storage.DATA_ROOT, 'backups');
const META_SUFFIX = '.meta.json';

function ensureDir(){ fs.mkdirSync(BACKUP_DIR,{recursive:true}); }
function stamp(d=new Date()){ return d.toISOString().replace(/[:.]/g,'-'); }
function sha256(file){ const h=crypto.createHash('sha256'); h.update(fs.readFileSync(file)); return h.digest('hex'); }
function safeName(name){ const s=path.basename(String(name||'')); if(!/^db-[0-9T-]+Z\.json$/.test(s)) throw new Error('Tên backup không hợp lệ.'); return s; }
function validateDatabaseObject(db){
  if(!db || typeof db!=='object' || Array.isArray(db)) throw new Error('Database phải là JSON object.');
  const issues=[];
  if(!db.users || typeof db.users!=='object' || Array.isArray(db.users)) issues.push('users phải là object');
  for(const k of ['requests','jobs','downloads','vietsubs','usage','coinLedger']) if(db[k]!=null && !Array.isArray(db[k])) issues.push(`${k} phải là array`);
  if(issues.length) throw new Error('Database không hợp lệ: '+issues.join('; '));
  return true;
}
function integrityCheck(file=storage.DB_FILE){
  const result={ok:false,file,checkedAt:new Date().toISOString(),bytes:0,sha256:null,issues:[]};
  try{
    if(!fs.existsSync(file)) throw new Error('Không tìm thấy database.');
    const raw=fs.readFileSync(file,'utf8'); result.bytes=Buffer.byteLength(raw);
    const db=JSON.parse(raw); validateDatabaseObject(db); result.sha256=crypto.createHash('sha256').update(raw).digest('hex'); result.ok=true;
    result.counts={users:Object.keys(db.users||{}).length,requests:(db.requests||[]).length,jobs:(db.jobs||[]).length,ledger:(db.coinLedger||[]).length};
  }catch(e){ result.issues.push(e.message||String(e)); }
  return result;
}
function createBackup({reason='manual',retain=14}={}){
  ensureDir();
  const check=integrityCheck(storage.DB_FILE); if(!check.ok) throw new Error('Không backup vì database hiện tại lỗi: '+check.issues.join('; '));
  const name=`db-${stamp()}.json`; const out=path.join(BACKUP_DIR,name); const tmp=out+'.tmp';
  fs.copyFileSync(storage.DB_FILE,tmp); fs.renameSync(tmp,out);
  const meta={name,createdAt:new Date().toISOString(),reason:String(reason).slice(0,80),bytes:fs.statSync(out).size,sha256:sha256(out),source:path.basename(storage.DB_FILE)};
  fs.writeFileSync(out+META_SUFFIX,JSON.stringify(meta,null,2));
  pruneBackups(retain);
  return meta;
}
function listBackups(limit=30){
  ensureDir();
  return fs.readdirSync(BACKUP_DIR).filter(n=>/^db-.*\.json$/.test(n)&&!n.endsWith(META_SUFFIX)).map(name=>{
    const file=path.join(BACKUP_DIR,name); let meta={}; try{meta=JSON.parse(fs.readFileSync(file+META_SUFFIX,'utf8'));}catch(_){ }
    const st=fs.statSync(file); return {name,createdAt:meta.createdAt||st.mtime.toISOString(),reason:meta.reason||'legacy',bytes:st.size,sha256:meta.sha256||sha256(file)};
  }).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,Math.max(1,Math.min(Number(limit)||30,100)));
}
function pruneBackups(retain=14){
  const keep=Math.max(3,Math.min(Number(retain)||14,60)); const rows=listBackups(1000);
  for(const row of rows.slice(keep)){ for(const f of [path.join(BACKUP_DIR,row.name),path.join(BACKUP_DIR,row.name)+META_SUFFIX]) try{fs.unlinkSync(f);}catch(_){} }
}
function restoreBackup(name,{confirmation=''}={}){if(require('./single-writer-lock').inspect(storage.DATA_ROOT))throw Error('Dừng ứng dụng trước khi phục hồi. Dùng quy trình snapshot đầy đủ vào thư mục trống trong hướng dẫn 1.0.24.');
  if(String(confirmation)!=='RESTORE') throw new Error('Cần confirmation=RESTORE để phục hồi database.');
  ensureDir(); name=safeName(name); const src=path.join(BACKUP_DIR,name); if(!fs.existsSync(src)) throw new Error('Không tìm thấy backup.');
  const check=integrityCheck(src); if(!check.ok) throw new Error('Backup bị lỗi: '+check.issues.join('; '));
  const safety=createBackup({reason:'pre-restore-safety',retain:30});
  const tmp=storage.DB_FILE+'.restore.tmp'; fs.copyFileSync(src,tmp); fs.renameSync(tmp,storage.DB_FILE);
  return {restored:name,safetyBackup:safety.name,check};
}
let lastAutoDate='';
function ensureDatabaseForBackup(){
  if(fs.existsSync(storage.DB_FILE)) return;
  // Fresh CLEAN releases intentionally do not ship runtime db.json. Bootstrap it
  // before the first automatic backup so day-one protection is not skipped.
  require('../data/db').readDB();
}
function runDailyAutoBackup(){
  const now=new Date(); const key=now.toISOString().slice(0,10); if(lastAutoDate===key) return null;
  ensureDatabaseForBackup();
  const existing=listBackups(100).find(x=>String(x.createdAt).slice(0,10)===key && x.reason==='daily-auto');
  if(existing){ lastAutoDate=key; return existing; }
  const created=createBackup({reason:'daily-auto',retain:Number(process.env.BACKUP_RETENTION_DAYS||14)});
  lastAutoDate=key;
  return created;
}
function startAutoBackup(){
  if(String(process.env.AUTO_BACKUP_ENABLED||'true').toLowerCase()==='false') return null;
  try{runDailyAutoBackup();}catch(e){console.error('[backup] auto backup failed:',e.message);}
  const timer=setInterval(()=>{try{runDailyAutoBackup();}catch(e){console.error('[backup] auto backup failed:',e.message);}},60*60*1000); if(timer.unref)timer.unref(); return timer;
}
module.exports={BACKUP_DIR,integrityCheck,createBackup,listBackups,restoreBackup,pruneBackups,startAutoBackup,runDailyAutoBackup,validateDatabaseObject};
