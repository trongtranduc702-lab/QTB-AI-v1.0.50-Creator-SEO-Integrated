#!/usr/bin/env node
'use strict';
const fs=require('fs');
const path=require('path');
const {spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..');
const allowMissing=process.argv.includes('--allow-missing-node-modules');
const required=['express','express-session','multer','passport','passport-google-oauth20'];
const checks=[];
function push(name,ok,detail,severity='error'){checks.push({name,ok,detail,severity});}
for(const name of required){
  try{require.resolve(name,{paths:[root]});push(`node:${name}`,true,'installed');}
  catch(_){push(`node:${name}`,allowMissing,allowMissing?'deferred: run npm ci before start':'missing - run npm ci',allowMissing?'warning':'error');}
}
for(const bin of ['ffmpeg','ffprobe']){
  const r=spawnSync(bin,['-version'],{encoding:'utf8'});
  push(bin,r.status===0,r.status===0?String(r.stdout).split(/\r?\n/)[0]:(r.error?.message||String(r.stderr||'not found')));
}
const dataDir=path.resolve(process.env.DATA_DIR||path.join(root,'data'));
try{fs.mkdirSync(dataDir,{recursive:true});const probe=path.join(dataDir,'.qtb-write-probe');fs.writeFileSync(probe,'ok');fs.unlinkSync(probe);push('storage:writable',true,dataDir);}catch(e){push('storage:writable',false,e.message);}
const role=String(process.env.MEDIA_NODE_ROLE||'all').toLowerCase();
const remote=String(process.env.MEDIA_WORKER_URL||'').trim();
if(role==='core') push('worker:core-config',Boolean(remote),remote||'MEDIA_WORKER_URL missing on core');
else push('worker:core-config',true,`role=${role}`,'info');
const failed=checks.filter(x=>!x.ok&&x.severity==='error');
console.log(JSON.stringify({ok:failed.length===0,version:'1.0.2',checks},null,2));
process.exit(failed.length?1:0);
