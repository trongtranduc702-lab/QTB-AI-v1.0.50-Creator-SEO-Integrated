'use strict';
const fs=require('fs'); const path=require('path'); const storage=require('../storage');
const LOG_DIR=path.join(storage.DATA_ROOT,'logs');
function ensure(){fs.mkdirSync(LOG_DIR,{recursive:true});}
function logFile(){return path.join(LOG_DIR,'qtb-runtime.log');}
function rotate(){ensure();const f=logFile();if(!fs.existsSync(f))return;const max=Math.max(1,Number(process.env.LOG_MAX_MB||5))*1024*1024;if(fs.statSync(f).size<max)return;const keep=Math.max(2,Math.min(Number(process.env.LOG_RETENTION_FILES||7)||7,30));for(let i=keep-1;i>=1;i--){const a=`${f}.${i}`,b=`${f}.${i+1}`;if(fs.existsSync(a)){try{if(i+1>keep)fs.unlinkSync(a);else fs.renameSync(a,b);}catch(_){}}}try{fs.renameSync(f,`${f}.1`);}catch(_){} }
function write(level,event,data={}){try{rotate();ensure();const row={at:new Date().toISOString(),level,event,...data};fs.appendFileSync(logFile(),JSON.stringify(row)+'\n');}catch(_){}}
function listFiles(){ensure();return fs.readdirSync(LOG_DIR).filter(n=>/^qtb-runtime\.log(?:\.\d+)?$/.test(n)).map(n=>{const s=fs.statSync(path.join(LOG_DIR,n));return{name:n,bytes:s.size,modifiedAt:s.mtime.toISOString()};}).sort((a,b)=>new Date(b.modifiedAt)-new Date(a.modifiedAt));}
module.exports={LOG_DIR,write,rotate,listFiles};
