#!/usr/bin/env node
'use strict';
require('../server/services/env-loader').loadEnv();
const crypto=require('crypto');
const fs=require('fs');
const http=require('http');
const https=require('https');
const path=require('path');
const {spawnSync}=require('child_process');
const storage=require('../server/storage');
const background=require('../server/services/vietsub-background');
const remote=require('../server/services/remote-media-worker');
const sharedProbe=require('../server/services/shared-storage-probe');
const {readDB,writeDB}=require('../server/data/db');

const allowRemote=String(process.env.QTB_E2E_ALLOW_REMOTE||'')==='1';
const coreUrl=String(process.env.QTB_E2E_CORE_URL||`http://127.0.0.1:${process.env.PORT||3000}`).replace(/\/+$/,'');
const workerUrl=String(process.env.QTB_MEDIA_WORKER_URL||'').replace(/\/+$/,'');
const keep=String(process.env.QTB_E2E_KEEP||'')==='1';
const skipMedia=String(process.env.QTB_E2E_SKIP_MEDIA||'')==='1';
const timeoutMs=Math.max(15000,Math.min(180000,Number(process.env.QTB_E2E_TIMEOUT_MS||90000)));

function isLocal(url){try{const h=new URL(url).hostname;return ['127.0.0.1','localhost','::1'].includes(h);}catch(_){return false;}}
function request(method,url,body,headers={}){return new Promise((resolve,reject)=>{const u=new URL(url);const lib=u.protocol==='https:'?https:http;const payload=body==null?'':JSON.stringify(body);const req=lib.request(u,{method,timeout:10000,headers:{...(payload?{'content-type':'application/json','content-length':Buffer.byteLength(payload)}:{}),...headers}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const raw=Buffer.concat(chunks).toString('utf8');let data={};try{data=JSON.parse(raw||'{}')}catch(_){data={raw}}resolve({ok:res.statusCode>=200&&res.statusCode<300,status:res.statusCode,data});});});req.on('timeout',()=>req.destroy(new Error('request timeout')));req.on('error',reject);if(payload)req.write(payload);req.end();});}
function ffmpegBin(){return String(process.env.FFMPEG_PATH||'ffmpeg');}
function ffprobeBin(){return String(process.env.FFPROBE_PATH||'ffprobe');}
function probeDuration(file){const r=spawnSync(ffprobeBin(),['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',file],{encoding:'utf8',windowsHide:true});const n=Number(String(r.stdout||'').trim());return r.status===0&&Number.isFinite(n)?n:0;}
function generateTinyVideo(file){const r=spawnSync(ffmpegBin(),['-y','-f','lavfi','-i','color=c=0x24113f:s=640x360:r=24:d=2.2','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=2.2','-shortest','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',file],{encoding:'utf8',windowsHide:true});if(r.status!==0||!fs.existsSync(file))throw new Error('Không tạo được video probe bằng ffmpeg: '+String(r.stderr||'').slice(-600));}
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
async function main(){
  if(!workerUrl) throw new Error('Thiếu QTB_MEDIA_WORKER_URL. Hãy chạy test trên Core sau khi cấu hình Worker.');
  if((!isLocal(coreUrl)||!isLocal(workerUrl))&&!allowRemote) throw new Error('Đang trỏ tới VPS/domain thật. Đặt QTB_E2E_ALLOW_REMOTE=1 để xác nhận chạy test 2 VPS.');
  if(!remote.token()) throw new Error('Thiếu QTB_MEDIA_WORKER_TOKEN.');

  const coreHealth=await request('GET',coreUrl+'/healthz');
  if(!coreHealth.ok) throw new Error(`Core /healthz FAIL HTTP ${coreHealth.status}`);
  const coreReady=await request('GET',coreUrl+'/readyz');
  if(!coreReady.ok) throw new Error(`Core /readyz FAIL HTTP ${coreReady.status}`);
  const workerHealth=await remote.health();
  if(!workerHealth?.ok) throw new Error('Worker health FAIL: '+String(workerHealth?.error||workerHealth?.status||'unknown'));
  console.log(`✅ Core + Worker health PASS (${coreUrl} -> ${workerUrl})`);

  const probe=sharedProbe.createProbe({kind:'v10.25-2vps-e2e'});
  try{
    const visible=await remote.storageProbe(probe.relativePath,probe.sha256);
    if(!visible?.ok||!visible?.match) throw new Error('Worker không nhìn thấy cùng shared storage: '+JSON.stringify(visible));
    console.log(`✅ Shared storage PASS (${probe.relativePath}, ${visible.size} bytes)`);
  }finally{sharedProbe.cleanupProbe(probe.relativePath);}

  if(skipMedia){console.log('⚠️ QTB_E2E_SKIP_MEDIA=1: bỏ qua FFmpeg dispatch test.');return;}
  const jobId='vs_'+crypto.randomBytes(6).toString('hex');
  const dir=background.jobDir(jobId);fs.mkdirSync(dir,{recursive:true});
  const input=path.join(dir,'input-e2e.mp4');
  generateTinyVideo(input);
  const duration=probeDuration(input);if(duration<=0)throw new Error('ffprobe không đọc được video probe.');
  const now=new Date().toISOString();
  const rec={id:jobId,userId:'__qtb_e2e__',originalName:'v10.25-e2e.mp4',durationSec:duration,resolution:'640x360',sizeMB:Number((fs.statSync(input).size/1048576).toFixed(3)),coinCost:0,status:'queued',files:[],error:null,refunded:false,background:true,createdAt:now,completedAt:null};
  const payload={jobId,dir,videoPath:input,userId:'__qtb_e2e__',cost:0,durationSec:duration,splitOn:false,splitMode:'duration',splitParts:0,splitSeconds:60,splitPlatform:'video',rec,options:{doVietsub:false,customSrtOn:false,ttsOn:false,wmOn:false,resizeOn:false,hasTrim:true,trimStart:0,trimEnd:Math.min(1.25,Math.max(.5,duration-.05)),flipH:false,rotate:0}};
  background.writePayload(jobId,payload);background.writeStatus(jobId,{...rec,queuedAt:now,log:'v10.25 2-VPS E2E probe\n',workerPid:null});
  const dispatched=await remote.startVietsub(jobId,{force:true});
  if(!dispatched?.ok) throw new Error('Remote dispatch FAIL: '+JSON.stringify(dispatched));
  const deadline=Date.now()+timeoutMs;let status=null;
  while(Date.now()<deadline){status=background.readStatus(jobId);if(status&&['done','failed','cancelled'].includes(String(status.status)))break;await sleep(500);}
  status=background.readStatus(jobId)||status;
  if(!status||status.status!=='done') throw new Error('2-VPS media job FAIL/timeout: '+JSON.stringify({status:status?.status,error:status?.error,phase:status?.phase,dispatch:dispatched}));
  const output=path.join(dir,'output.mp4');const outDuration=probeDuration(output);
  if(!fs.existsSync(output)||outDuration<=0)throw new Error('Worker báo done nhưng output.mp4 không hợp lệ.');
  console.log(`✅ 2-VPS Vietsub media path PASS (${jobId}, output ${outDuration.toFixed(2)}s, Coin=0)`);
  if(!keep){try{fs.rmSync(dir,{recursive:true,force:true});}catch(_){}try{const db=readDB();if(Array.isArray(db.vietsubs)){db.vietsubs=db.vietsubs.filter(x=>x.id!==jobId);writeDB(db);}}catch(_){}}
}
main().catch(err=>{console.error('❌ v10.25 2-VPS E2E:',err?.stack||err);process.exit(1);});
