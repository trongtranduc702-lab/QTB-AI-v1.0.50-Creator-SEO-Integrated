#!/usr/bin/env node
'use strict';
const fs=require('fs');
const path=require('path');
const {spawnSync}=require('child_process');
require('../server/services/env-loader').loadEnv();
const pkg=require('../package.json');
const env=process.env;
const adminGoogle=require('../server/services/admin-google-access');
const checks=[];
const add=(name,ok,detail)=>checks.push({name,status:ok?'PASS':'FAIL',detail});
const existsCmd=(cmd,args=['-version'])=>{const r=spawnSync(cmd,args,{encoding:'utf8'});return !r.error&&r.status===0;};
const role=String(env.QTB_NODE_ROLE||'all').trim().toLowerCase();
const dataBackend=String(env.DATA_BACKEND||'json').trim().toLowerCase();
const cacheBackend=String(env.CACHE_BACKEND||(env.REDIS_URL?'redis':'memory')).trim().toLowerCase();
add('node-role',['core','worker','all'].includes(role),role||'missing QTB_NODE_ROLE');
add('node-version',Number(process.versions.node.split('.')[0])>=18,process.version);
add('SESSION_SECRET',String(env.SESSION_SECRET||'').length>=32,env.SESSION_SECRET?'configured':'missing/too short');
if(role!=='worker'){
  const adminEmails=adminGoogle.configuredEmails();
  add('ADMIN_GOOGLE_EMAILS',adminEmails.length>=1,adminEmails.length>=1?`${adminEmails.length} Gmail admin configured`:'At least one Gmail admin required');
  add('ADMIN_GOOGLE_PASSWORD',adminGoogle.passwordConfigured(),adminGoogle.passwordConfigured()?'Second admin password configured':'Set ADMIN_GOOGLE_PASSWORD to at least 12 characters');
  add('GOOGLE_CLIENT_ID',String(env.GOOGLE_CLIENT_ID||'').trim().length>10,env.GOOGLE_CLIENT_ID?'configured':'missing');
  add('GOOGLE_CLIENT_SECRET',String(env.GOOGLE_CLIENT_SECRET||'').trim().length>10,env.GOOGLE_CLIENT_SECRET?'configured':'missing');
  if(adminGoogle.passwordLoginEnabled()){
    add('ADMIN_USERNAME',String(env.ADMIN_USERNAME||'').trim().length>=2,env.ADMIN_USERNAME?'configured':'missing');
    add('ADMIN_PASSWORD',String(env.ADMIN_PASSWORD||'').length>=10,env.ADMIN_PASSWORD?'configured':'missing/too short');
  }
  add('app-base-url',/^https:\/\//.test(String(env.APP_BASE_URL||'')),env.APP_BASE_URL||'missing HTTPS APP_BASE_URL');
}
if(role==='core'){
  add('worker-url',/^https?:\/\//.test(String(env.QTB_MEDIA_WORKER_URL||'')),env.QTB_MEDIA_WORKER_URL||'missing QTB_MEDIA_WORKER_URL');
  add('worker-token',String(env.QTB_MEDIA_WORKER_TOKEN||'').length>=32,env.QTB_MEDIA_WORKER_TOKEN?'configured':'missing/too short');
}
if(role==='worker') add('worker-token',String(env.QTB_MEDIA_WORKER_TOKEN||'').length>=32,env.QTB_MEDIA_WORKER_TOKEN?'configured':'missing/too short');
const dataDir=path.resolve(env.DATA_DIR||'data');
try{fs.mkdirSync(dataDir,{recursive:true});const f=path.join(dataDir,'.qtb-preflight-write');fs.writeFileSync(f,'ok');fs.unlinkSync(f);add('data-dir-write',true,dataDir);}catch(e){add('data-dir-write',false,dataDir);}
const ffmpeg=env.FFMPEG_PATH||'ffmpeg', ffprobe=env.FFPROBE_PATH||'ffprobe', ytdlp=env.YTDLP_PATH||'yt-dlp';
add('ffmpeg',existsCmd(ffmpeg),ffmpeg);add('ffprobe',existsCmd(ffprobe),ffprobe);add('yt-dlp',existsCmd(ytdlp,['--version']),ytdlp);
for(const mod of ['express','express-session','multer','passport']){try{require.resolve(mod);add('module:'+mod,true,'installed');}catch{add('module:'+mod,false,'run npm ci');}}
if(dataBackend==='postgres'){
  add('database-url',/^postgres(ql)?:\/\//.test(String(env.DATABASE_URL||'')),'DATA_BACKEND=postgres');
  try{require.resolve('pg');add('module:pg',true,'installed');}catch{add('module:pg',false,'DATA_BACKEND=postgres needs pg');}
}else{
  add('data-backend',dataBackend==='json',`DATA_BACKEND=${dataBackend||'json'} (persistent DATA_DIR required)`);
}
if(cacheBackend==='redis'){
  add('redis-url',/^rediss?:\/\//.test(String(env.REDIS_URL||'')),'CACHE_BACKEND=redis');
  try{require.resolve('redis');add('module:redis',true,'installed');}catch{add('module:redis',false,"CACHE_BACKEND=redis needs package 'redis'");}
}else{
  add('cache-backend',cacheBackend==='memory'||cacheBackend==='upstash',`CACHE_BACKEND=${cacheBackend}`);
}
const failures=checks.filter(x=>x.status==='FAIL');
console.log(`QTB.AI ${pkg.version} production preflight (${role||'unknown'})`);
for(const c of checks) console.log(c.status.padEnd(4),c.name,'-',c.detail);
console.log(`Result: ${failures.length?'FAIL':'PASS'} (${checks.length-failures.length}/${checks.length})`);
process.exitCode=failures.length?1:0;
