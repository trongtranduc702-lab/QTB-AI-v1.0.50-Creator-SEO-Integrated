'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-reference-tests-'));
process.env.DATA_DIR=temp;
const {createService,segments}=require('../server/services/reference-analysis');
const {apply}=require('../public/js/qtb-reference-structure');
const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',ffprobe=process.env.FFPROBE_PATH||'ffprobe';
const available=[ffmpeg,ffprobe].every(bin=>spawnSync(bin,['-version']).status===0);
function upload(name='sample.mp4',bytes=Buffer.from('sample')){const file=path.join(temp,Math.random().toString(16).slice(2));fs.writeFileSync(file,bytes);return{path:file,originalname:name}}
async function until(service,id,owner){const deadline=Date.now()+20000;while(Date.now()<deadline){const job=service.get(id,owner);if(['done','failed','cancelled'].includes(job.status))return job;await new Promise(r=>setTimeout(r,30))}throw Error('Job did not finish')}
test.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
test('detected scene boundaries stay contiguous, bounded and retain measured endpoints',()=>{
  const result=segments([0,.1,1,1,2,2.9,NaN],3);assert.deepEqual(result.map(s=>[s.start,s.end]),[[0,1],[1,2],[2,3]]);
  assert.deepEqual(segments([],3).map(s=>[s.start,s.end]),[[0,3]]);
  const many=segments(Array.from({length:99},(_,i)=>i*.6),60);assert.equal(many.length,18);assert.equal(many.at(-1).end,60);assert.equal(many.reduce((n,s)=>n+s.seconds,0),60);
  assert.throws(()=>segments([],NaN));assert.throws(()=>segments([],61));
});
test('timing adaptation uses only the owning project content, preserves offset and does not mutate inputs',()=>{
  const plan={title:'Own project',scenes:[{start:5,end:8,caption:'My product',useMedia:false},{start:8,end:11,caption:'My CTA',useMedia:false}]},report={duration:3,scenes:segments([1,2],3)};
  const before=JSON.stringify(plan),adapted=apply(plan,report,20);
  assert.equal(JSON.stringify(plan),before);assert.deepEqual(adapted.scenes.map(s=>[s.start,s.end]),[[5,7],[7,9],[9,11]]);assert.equal(adapted.totalSeconds,6);
  assert.ok(adapted.scenes.every(s=>['My product','My CTA'].includes(s.caption)));assert.ok(!JSON.stringify(adapted).includes('thumbnail'));
});
test('timing adaptation rejects locked templates, gaps, invalid source ranges and corrupt reports',()=>{
  const plan={scenes:[{start:0,end:6}]},report={duration:3,scenes:segments([1,2],3)};
  assert.throws(()=>apply({...plan,templateLock:{}},report,6));assert.throws(()=>apply({...plan,templateId:'locked'},report,6));assert.throws(()=>apply(plan,report,2));
  assert.throws(()=>apply(plan,{duration:3,scenes:[{start:0,end:1},{start:2,end:3}]},6));
  const small=apply({scenes:[{start:0,end:1}]},report,1);assert.ok(small.scenes.every(s=>s.end-s.start>=.8));
});
test('bounded queue enforces one job per owner and cancellation releases pending input',async(t)=>{
  const service=createService({root:path.join(temp,'queue'),shouldWait:()=>true});t.after(()=>service.close());
  const first=service.submit('a',upload());assert.equal(first.status,'queued');assert.equal(first.queuePosition,1);
  assert.throws(()=>service.submit('a',upload()),/một video/);assert.equal(service.get(first.id,'b'),null);assert.equal(service.cancel(first.id,'b'),null);
  for(let i=0;i<7;i++)service.submit('user'+i,upload());assert.throws(()=>service.submit('overflow',upload()),/đầy/);
  assert.equal(service.cancel(first.id,'a').status,'cancelled');assert.ok(!fs.existsSync(path.join(temp,'queue',first.id,'input')));
});
test('restart fails interrupted jobs, preserves completed reports and purges expired records',async(t)=>{
  const root=path.join(temp,'restart');let now=1000;let service=createService({root,clock:()=>now,shouldWait:()=>true});
  const job=service.submit('a',upload());await service.close();service=createService({root,clock:()=>now,shouldWait:()=>true});t.after(()=>service.close());
  assert.equal(service.get(job.id,'a').status,'failed');assert.match(service.get(job.id,'a').error,/khởi động lại/);
  now=1000+25*60*60*1000;assert.equal(service.get(job.id,'a'),null);assert.ok(!fs.existsSync(path.join(root,job.id)));
});
test('actual FFmpeg pipeline finds three hard cuts and keeps generated frames private',{skip:!available},async(t)=>{
  const fixture=path.join(temp,'three-colors.mp4');
  const args=['-y','-hide_banner','-loglevel','error','-f','lavfi','-i','color=red:s=320x180:r=10:d=1','-f','lavfi','-i','color=green:s=320x180:r=10:d=1','-f','lavfi','-i','color=blue:s=320x180:r=10:d=1','-filter_complex','[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]','-map','[v]','-threads','1','-c:v','libx264','-pix_fmt','yuv420p',fixture];
  const generated=spawnSync(ffmpeg,args,{encoding:'utf8',timeout:15000});assert.equal(generated.status,0,generated.stderr);
  const root=path.join(temp,'actual'),service=createService({root,ffmpeg,ffprobe});t.after(()=>service.close());
  const submitted=service.submit('owner-a',upload('demo.mp4',fs.readFileSync(fixture))),job=await until(service,submitted.id,'owner-a');
  assert.equal(job.status,'done',job.error);assert.equal(job.result.sceneCount,3);assert.ok(Math.abs(job.result.duration-3)<.1);
  assert.ok(Math.abs(job.result.scenes[1].start-1)<.11);assert.ok(Math.abs(job.result.scenes[2].start-2)<.11);
  assert.equal(service.frame(job.id,0,'owner-b'),null);assert.equal(service.frame(job.id,'../job.json','owner-a'),null);
  assert.ok(fs.readFileSync(service.frame(job.id,0,'owner-a')).subarray(0,2).equals(Buffer.from([255,216])));
  assert.ok(!fs.existsSync(path.join(root,job.id,'input')));assert.ok(!JSON.stringify(job).includes(root));
  await service.close();const recovered=createService({root,ffmpeg,ffprobe});t.after(()=>recovered.close());assert.equal(recovered.get(job.id,'owner-a').result.sceneCount,3);
});
test('invalid media fails cleanly with no input retention',{skip:!available},async(t)=>{
  const root=path.join(temp,'invalid'),service=createService({root,ffmpeg,ffprobe});t.after(()=>service.close());
  const submitted=service.submit('owner',upload()),job=await until(service,submitted.id,'owner');assert.equal(job.status,'failed');assert.ok(!fs.existsSync(path.join(root,job.id,'input')));
});
test('video longer than 60 seconds is rejected before scene decoding',{skip:!available},async(t)=>{
  const fixture=path.join(temp,'long.mp4');
  const generated=spawnSync(ffmpeg,['-y','-hide_banner','-loglevel','error','-f','lavfi','-i','color=black:s=32x32:r=1:d=61','-threads','1','-c:v','libx264',fixture],{encoding:'utf8',timeout:10000});assert.equal(generated.status,0,generated.stderr);
  const root=path.join(temp,'long'),service=createService({root,ffmpeg,ffprobe});t.after(()=>service.close());
  const submitted=service.submit('a',upload('long.mp4',fs.readFileSync(fixture))),job=await until(service,submitted.id,'a');assert.equal(job.status,'failed');assert.match(job.error,/60 giây/);assert.equal(job.framesReady,0);assert.ok(!fs.existsSync(path.join(root,job.id,'input')));
});
test('running cancellation kills the child and releases the shared slot',async(t)=>{
  const {EventEmitter}=require('events');let killed=0,idle=0;
  function slowProcess(){const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{killed++;setImmediate(()=>child.emit('close',null,'SIGKILL'));return true};return child}
  const service=createService({root:path.join(temp,'cancel'),spawnProcess:slowProcess,onIdle:()=>idle++});t.after(()=>service.close());
  const job=service.submit('a',upload());await new Promise(r=>setTimeout(r,20));assert.ok(service.isRunning());
  assert.equal(service.cancel(job.id,'a').status,'cancelling');const result=await until(service,job.id,'a');
  assert.equal(result.status,'cancelled');assert.equal(killed,1);assert.ok(!service.isRunning());assert.equal(idle,1);
});
test('a timed-out media command fails without leaving an active process',async(t)=>{
  const {EventEmitter}=require('events');let killed=0;
  function slowProcess(){const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{killed++;setImmediate(()=>child.emit('close',null,'SIGKILL'));return true};return child}
  const service=createService({root:path.join(temp,'timeout'),spawnProcess:slowProcess,timeoutMs:20});t.after(()=>service.close());
  const job=service.submit('a',upload()),result=await until(service,job.id,'a');assert.equal(result.status,'failed');assert.match(result.error,/quá thời gian/);assert.equal(killed,1);assert.ok(!service.isRunning());
});
test('HTTP routes deny anonymous and cross-owner access before accepting uploads',async(t)=>{
  const express=require('express'),{createRouter}=require('../server/routes/reference-analysis');
  const service=createService({root:path.join(temp,'api'),shouldWait:()=>true});t.after(()=>service.close());
  const job=service.submit('owner-a',upload());const old=process.env.NODE_ENV;process.env.NODE_ENV='production';
  t.after(()=>{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old});
  const app=express();app.use((req,res,next)=>{if(req.headers['x-test-owner'])req.user={userId:req.headers['x-test-owner']};next()});app.use('/api/video60',createRouter(service));
  const server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject)});t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections()}));
  const base=`http://127.0.0.1:${server.address().port}/api/video60`;
  for(const endpoint of ['/reference-jobs','/reference-status'])assert.equal((await fetch(base+endpoint)).status,401);
  assert.equal((await fetch(base+'/reference-jobs',{method:'POST',body:'invalid'})).status,401);
  const headers={'x-test-owner':'owner-b'};assert.equal((await fetch(base+'/reference-jobs/'+job.id,{headers})).status,404);assert.equal((await fetch(base+'/reference-jobs/'+job.id+'/frame/0',{headers})).status,404);
  assert.equal((await fetch(base+'/reference-jobs/'+job.id+'/cancel',{method:'POST',headers})).status,404);
  const list=await (await fetch(base+'/reference-jobs',{headers})).json();assert.equal(list.jobs.length,0);
  const invalid=new FormData();invalid.append('referenceVideo',new Blob(['not a video'],{type:'video/mp4'}),'fake.mp4');assert.equal((await fetch(base+'/reference-jobs',{method:'POST',headers,body:invalid})).status,400);
  const own=await fetch(base+'/reference-jobs/'+job.id,{headers:{'x-test-owner':'owner-a'}});assert.equal(own.status,200);assert.match(own.headers.get('cache-control'),/no-store/);
});
