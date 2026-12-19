#!/usr/bin/env node
'use strict';
// Isolated local FFmpeg + actual status route + browser polling/reducer smoke.
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict'),{spawnSync}=require('child_process');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-v1028-'));process.env.DATA_DIR=scratch;process.env.NODE_ENV='test';
const background=require('../server/services/vietsub-background'),{processVietsubJob}=require('../server/services/vietsub-processor');
const {create}=require('../public/js/qtb-job-watch'),{reconcile}=require('../public/js/qtb-job-notices');
const express=require('express');
async function main(){
 const id='vs_a02800000001',uid='__qubi_smoke__',dir=background.jobDir(id);fs.mkdirSync(dir,{recursive:true});
 const input=path.join(dir,'probe.mp4');const ff=spawnSync(process.env.FFMPEG_PATH||'ffmpeg',['-y','-f','lavfi','-i','color=c=0x24113f:s=320x240:r=24:d=2','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p',input],{encoding:'utf8'});assert.equal(ff.status,0,ff.stderr.slice(-500));
 const rec={id,userId:uid,status:'queued',originalName:'Qubi smoke',createdAt:new Date().toISOString(),coinCost:0,files:[]};background.writeStatus(id,rec);
 const app=express();app.use('/api/vietsub',require('../server/routes/vietsub'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 let watch,guard;const doc=new EventTarget(),win=new EventTarget();doc.hidden=false;let previous={},events=[],seen=[];
 try{
  const completed=new Promise((resolve,reject)=>{guard=setTimeout(()=>reject(Error('Smoke timeout')),25000);watch=create({url:`http://127.0.0.1:${server.address().port}/api/vietsub/${id}`,doc,win,nav:{onLine:true},delay:150,onState:(state,d)=>{seen.push(state);const out=reconcile(previous,[{...rec,...d,kind:'vietsub'}],Date.now());previous=out.next;events.push(...out.events)},onTerminal:(state,d)=>state==='done'?resolve(d):reject(Error(state+': '+d.error))})});
  // Let the first request observe the genuinely queued record.
  await new Promise(r=>setTimeout(r,200));
  const result=await processVietsubJob({jobId:id,dir,videoPath:input,userId:uid,cost:0,durationSec:2,splitOn:false,splitMode:'duration',splitSeconds:60,splitPlatform:'video',rec,options:{doVietsub:false,customSrtOn:false,ttsOn:false,wmOn:false,resizeOn:false,hasTrim:true,trimStart:0,trimEnd:1.25,flipH:false,rotate:0}},{updateStatus:next=>background.writeStatus(id,next)});
  const observed=await completed;assert.equal(result.status,'done');assert.ok(observed.files.some(f=>f.name==='output.mp4'));assert.ok(seen.includes('queued'));assert.equal(events.length,1);assert.match(events[0].href,/kind=vietsub/);
  const probe=spawnSync(process.env.FFPROBE_PATH||'ffprobe',['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',path.join(dir,'output.mp4')],{encoding:'utf8'});assert.equal(probe.status,0);assert.ok(Number(probe.stdout)>0);
  console.log(JSON.stringify({pass:true,realMedia:true,states:seen,notices:events.length,outputSeconds:Number(probe.stdout),externalAI:false,coins:0}));
 }finally{clearTimeout(guard);watch?.stop();server.closeAllConnections();await new Promise(r=>server.close(r));fs.rmSync(scratch,{recursive:true,force:true})}
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)});
