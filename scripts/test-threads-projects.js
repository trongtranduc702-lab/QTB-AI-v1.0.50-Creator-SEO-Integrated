'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os'),{spawnSync}=require('child_process');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-threads-projects-'));process.env.DATA_DIR=root;
const {createService}=require('../server/services/threads-projects');
const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',ffprobe=process.env.FFPROBE_PATH||'ffprobe';
const available=[ffmpeg,ffprobe].every(p=>spawnSync(p,['-version']).status===0);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=','base64');
const id=n=>Number(n).toString(16).padStart(24,'0');let serial=0;
function file(data=png,name='shot.png',fieldname='screenshots'){const dest=path.join(root,'upload-'+(++serial));fs.writeFileSync(dest,data);return {path:dest,originalname:name,fieldname,size:data.length,mimetype:fieldname==='background'?'video/mp4':'image/png'}}
function input(n=1){return {id:id(n),revision:0,title:'Dự án của tôi',voice:'vi-narrator',width:92,top:12,background:null,scenes:[{id:'1',text:'Cảnh một',uploadIndex:0},{id:'2',text:'Cảnh hai',uploadIndex:1}]}}
function payload(p){return {id:p.id,revision:p.revision,title:p.title,voice:p.voice,width:p.width,top:p.top,background:p.background,scenes:p.scenes.map(s=>({id:s.id,text:s.text,assetId:s.assetId}))}}
async function until(service,jid,owner='a'){const end=Date.now()+30000;while(Date.now()<end){const job=service.job(owner,jid);if(['done','failed','cancelled'].includes(job.status))return job;await new Promise(r=>setTimeout(r,25))}throw Error('Job timeout')}
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
test('saved projects preserve private media, reject stale revisions and keep assets after invalid saves',async(t)=>{
 const svc=createService({root:path.join(root,'projects')});t.after(()=>svc.close());let p=svc.save('a',input(),{screenshots:[file(),file()]});
 assert.equal(p.revision,1);assert.ok(fs.existsSync(svc.asset('a',p.id,p.scenes[0].assetId).path));assert.throws(()=>svc.get('b',p.id),e=>e.status===404);assert.throws(()=>svc.asset('b',p.id,p.scenes[0].assetId),e=>e.status===404);
 const old=payload(p);p=svc.save('a',{...old,title:'Tên mới'});assert.equal(p.revision,2);assert.throws(()=>svc.save('a',old),e=>e.status===409);
 assert.throws(()=>svc.save('a',{...payload(p),scenes:[{id:'1',text:'bad',assetId:'../../etc/passwd'}]}));assert.ok(fs.existsSync(svc.asset('a',p.id,p.scenes[0].assetId).path));assert.equal(svc.get('a',p.id).title,'Tên mới');
});
test('partial voice failure retries only missing audio; repeated completed requests are idempotent',async(t)=>{
 let calls=0,shouldFail=true;const provider={isConfigured:()=>true,probeDuration:()=>1,synthesizeSpeech:async()=>{calls++;if(calls===2&&shouldFail){shouldFail=false;throw Error('Provider tạm lỗi')}return Buffer.from('test audio')}};
 const svc=createService({root:path.join(root,'voice'),provider});t.after(()=>svc.close());let p=svc.save('a',input(),{screenshots:[file(),file()]});
 let job=svc.start('a',p.id,'voice',p.revision);const duplicate=svc.start('a',p.id,'voice',p.revision);assert.equal(job.id,duplicate.id);assert.throws(()=>svc.save('a',payload(p)),e=>e.status===409);
 job=await until(svc,job.id);assert.equal(job.status,'failed');assert.equal(calls,2);p=svc.get('a',p.id);assert.ok(p.scenes[0].voiceUrl);assert.equal(p.scenes[1].voiceUrl,'');
 job=await until(svc,svc.start('a',p.id,'voice',p.revision).id);assert.equal(job.status,'done');assert.equal(calls,3);assert.equal(job.reused,1);assert.equal(svc.start('a',p.id,'voice',p.revision).id,job.id);
 p=svc.get('a',p.id);const edit=payload(p);edit.scenes[1].text='Nội dung mới';p=svc.save('a',edit);assert.ok(p.scenes[0].voiceUrl);assert.equal(p.scenes[1].voiceUrl,'');
 job=await until(svc,svc.start('a',p.id,'voice',p.revision).id);assert.equal(calls,4);assert.equal(job.reused,1);
});
test('OCR saves each completed scene so retries keep edited/completed text',async(t)=>{
 let calls=0;const provider={isConfigured:()=>true,responsesJson:async()=>{calls++;if(calls===2)throw Error('OCR lỗi');return {json:{text:'Nội dung '+calls,warning:''}}}};
 const svc=createService({root:path.join(root,'ocr'),provider});t.after(()=>svc.close());const data=input();data.scenes.forEach(s=>s.text='');let p=svc.save('a',data,{screenshots:[file(),file()]});
 let job=await until(svc,svc.start('a',p.id,'read',p.revision).id);assert.equal(job.status,'failed');p=svc.get('a',p.id);assert.equal(p.scenes[0].text,'Nội dung 1');assert.equal(p.scenes[1].text,'');
 job=await until(svc,svc.start('a',p.id,'read',p.revision).id);assert.equal(job.status,'done');assert.equal(calls,3);assert.equal(job.reused,1);
});
test('restart preserves cached audio and marks interrupted work as retryable failure',async(t)=>{
 const dir=path.join(root,'restart'),provider={isConfigured:()=>true,probeDuration:()=>1,synthesizeSpeech:async()=>Buffer.from('audio')};let svc=createService({root:dir,provider});
 let p=svc.save('a',input(),{screenshots:[file(),file()]});await until(svc,svc.start('a',p.id,'voice',p.revision).id);svc.setShouldWait(()=>true);p=svc.get('a',p.id);const edit=payload(p);edit.scenes[1].text='Sửa';p=svc.save('a',edit);const pending=svc.start('a',p.id,'voice',p.revision);await svc.close();
 svc=createService({root:dir,provider});t.after(()=>svc.close());assert.equal(svc.job('a',pending.id).status,'failed');assert.ok(svc.get('a',p.id).scenes[0].voiceUrl);const job=await until(svc,svc.start('a',p.id,'voice',p.revision).id);assert.equal(job.status,'done');assert.equal(job.reused,1);
});
test('storage and project quotas reject extra data',async(t)=>{
 const svc=createService({root:path.join(root,'quota'),maxOwnerBytes:1});t.after(()=>svc.close());assert.throws(()=>svc.save('a',input(),{screenshots:[file(),file()]}),e=>e.status===413);assert.equal(svc.list('a').length,0);
 const other=createService({root:path.join(root,'count')});t.after(()=>other.close());for(let n=1;n<=10;n++)other.save('a',{...input(n),scenes:[]});assert.throws(()=>other.save('a',{...input(11),scenes:[]}));
});
test('cancel stops a running provider and preserves the completed scene',async(t)=>{
 let calls=0;const provider={isConfigured:()=>true,probeDuration:()=>1,synthesizeSpeech:async({signal})=>{calls++;if(calls===1)return Buffer.from('audio');return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))}};
 const svc=createService({root:path.join(root,'cancel'),provider});t.after(()=>svc.close());const p=svc.save('a',input(),{screenshots:[file(),file()]});const job=svc.start('a',p.id,'voice',p.revision);
 while(calls<2)await new Promise(r=>setTimeout(r,10));assert.throws(()=>svc.cancel('b',job.id),e=>e.status===404);svc.cancel('a',job.id);assert.equal((await until(svc,job.id)).status,'cancelled');assert.ok(svc.get('a',p.id).scenes[0].voiceUrl);
});
test('HTTP routes require authentication and isolate projects, audio, outputs and jobs',async(t)=>{
 const old=process.env.NODE_ENV;process.env.NODE_ENV='production';t.after(()=>{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old});
 const svc=createService({root:path.join(root,'api'),shouldWait:()=>true});t.after(()=>svc.close());const p=svc.save('a',input(),{screenshots:[file(),file()]}),job=svc.start('a',p.id,'voice',p.revision);
 const express=require('express'),{createRouter}=require('../server/routes/threads-projects'),app=express();app.use((req,res,next)=>{if(req.headers['x-test-owner'])req.user={userId:req.headers['x-test-owner']};next()});app.use('/api/motion',createRouter(svc));
 const server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject)});t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections()}));const base=`http://127.0.0.1:${server.address().port}/api/motion`;
 for(const suffix of ['/threads-projects','/threads-jobs/active'])assert.equal((await fetch(base+suffix)).status,401);
 assert.equal((await fetch(base+'/threads-projects',{method:'POST',body:'invalid'})).status,401);
 for(const suffix of [`/threads-projects/${p.id}`,`/threads-projects/${p.id}/asset/${p.scenes[0].assetId}`,`/threads-projects/${p.id}/audio/${'a'.repeat(64)}`,`/threads-projects/${p.id}/output/${job.id}`,`/threads-jobs/${job.id}`])assert.equal((await fetch(base+suffix,{headers:{'x-test-owner':'b'}})).status,404);
 const response=await fetch(base+'/threads-projects/'+p.id,{headers:{'x-test-owner':'a'}});assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
});
test('saved project renders a real MP4 using cached speech without another provider call',{skip:!available},async(t)=>{
 const audio=path.join(root,'silence.mp3'),bg=path.join(root,'bg.mp4');
 for(const [args,target]of [[['-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','0.5','-c:a','libmp3lame'],audio],[['-f','lavfi','-i','color=black:s=320x568:r=10:d=1','-c:v','libx264','-threads','1','-pix_fmt','yuv420p'],bg]]){const r=spawnSync(ffmpeg,['-y','-loglevel','error',...args,target],{encoding:'utf8'});assert.equal(r.status,0,r.stderr)}
 const pic=path.join(root,'valid.png');const img=spawnSync(ffmpeg,['-y','-loglevel','error','-f','lavfi','-i','color=red:s=160x160','-frames:v','1',pic],{encoding:'utf8'});assert.equal(img.status,0,img.stderr);
 let calls=0;function probe(file){const r=spawnSync(ffprobe,['-v','error','-show_entries','format=duration','-of','csv=p=0',file],{encoding:'utf8'});return Number(r.stdout)}
 const provider={isConfigured:()=>true,probeDuration:probe,synthesizeSpeech:async()=>{calls++;return fs.readFileSync(audio)}};
 const svc=createService({root:path.join(root,'render'),provider});t.after(()=>svc.close());const data=input();data.uploadBackground=true;let p=svc.save('a',data,{screenshots:[file(fs.readFileSync(pic)),file(fs.readFileSync(pic))],background:[file(fs.readFileSync(bg),'bg.mp4','background')]});
 assert.equal((await until(svc,svc.start('a',p.id,'voice',p.revision).id)).status,'done');assert.equal(calls,2);
 const job=await until(svc,svc.start('a',p.id,'render',p.revision).id);assert.equal(job.status,'done',job.error);const output=svc.output('a',p.id,job.id);assert.ok(Math.abs(probe(output)-4)<.3);assert.equal(calls,2);assert.ok(svc.get('a',p.id).output.url);
 assert.throws(()=>svc.output('b',p.id,job.id),e=>e.status===404);
});
test('per-scene ElevenLabs voices persist, call selected IDs and reuse unchanged scene audio',async(t)=>{
 const oldFetch=global.fetch,oldKey=process.env.ELEVENLABS_API_KEY;process.env.ELEVENLABS_API_KEY='local-mock-only';let calls=[];
 global.fetch=async(url,opts)=>{calls.push({url:String(url),body:JSON.parse(opts.body)});return new Response(Buffer.from('fake mp3 bytes'),{status:200,headers:{'content-type':'audio/mpeg'}})};
 const provider={isConfigured:()=>false,probeDuration:()=>1};const svc=createService({root:path.join(root,'per-scene'),provider});t.after(async()=>{await svc.close();global.fetch=oldFetch;if(oldKey===undefined)delete process.env.ELEVENLABS_API_KEY;else process.env.ELEVENLABS_API_KEY=oldKey});
 let data=input(7);data.scenes[0].voice='eleven:KJmTHSk3TjHp87WObL98';data.scenes[1].voice='eleven:UsgbMVmY3U59ijwK5mdh';let p=svc.save('a',data,{screenshots:[file(),file()]});assert.equal(svc.get('a',p.id).scenes[1].voice,'eleven:UsgbMVmY3U59ijwK5mdh');let job=await until(svc,svc.start('a',p.id,'voice',p.revision).id);assert.equal(job.status,'done',job.error);assert.equal(calls.length,2);assert.match(calls[0].url,/KJmTHSk3TjHp87WObL98/);assert.match(calls[1].url,/UsgbMVmY3U59ijwK5mdh/);assert.equal(calls[0].body.text,'Cảnh một');
 p=svc.get('a',p.id);const edit={...payload(p),scenes:p.scenes.map(s=>({id:s.id,text:s.text,assetId:s.assetId,voice:s.voice}))};edit.scenes[1].voice='eleven:Hq7udsaTAvCBrAg8DSP2';p=svc.save('a',edit);job=await until(svc,svc.start('a',p.id,'voice',p.revision).id);assert.equal(job.status,'done',job.error);assert.equal(job.reused,1);assert.equal(calls.length,3);assert.match(calls[2].url,/Hq7udsaTAvCBrAg8DSP2/);
 assert.throws(()=>svc.save('a',{...edit,revision:p.revision,scenes:edit.scenes.map(s=>({...s,voice:'eleven:not-whitelisted'}))}),/Giọng đọc không hợp lệ/);
});
test('ElevenLabs without API key fails with clear message and no fake audio',async(t)=>{
 const old=process.env.ELEVENLABS_API_KEY;delete process.env.ELEVENLABS_API_KEY;const svc=createService({root:path.join(root,'no-eleven-key'),provider:{isConfigured:()=>false,probeDuration:()=>1}});t.after(async()=>{await svc.close();if(old!==undefined)process.env.ELEVENLABS_API_KEY=old});const d=input(8);d.scenes.forEach(s=>s.voice='eleven:KJmTHSk3TjHp87WObL98');const p=svc.save('a',d,{screenshots:[file(),file()]});const job=await until(svc,svc.start('a',p.id,'voice',p.revision).id);assert.equal(job.status,'failed');assert.match(job.error,/ELEVENLABS_API_KEY/);assert.equal(svc.get('a',p.id).audioReady,false);
});
test('two selected scene voices produce distinct audio segments in a real MP4',{skip:!available},async(t)=>{
 const oldFetch=global.fetch,oldKey=process.env.ELEVENLABS_API_KEY;process.env.ELEVENLABS_API_KEY='local-mock-only';const samples=[];
 for(const freq of [440,880]){const filePath=path.join(root,'tone-'+freq+'.mp3');const r=spawnSync(ffmpeg,['-y','-loglevel','error','-f','lavfi','-i',`sine=frequency=${freq}:duration=1`,'-c:a','libmp3lame',filePath],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);samples.push(fs.readFileSync(filePath))}
 const pic=path.join(root,'distinct-test.png'),bg=path.join(root,'distinct-bg.mp4');for(const args of [['-f','lavfi','-i','color=red:s=160x160','-frames:v','1',pic],['-f','lavfi','-i','color=black:s=320x568:r=10:d=1','-c:v','libx264','-threads','1','-pix_fmt','yuv420p',bg]]){const r=spawnSync(ffmpeg,['-y','-loglevel','error',...args],{encoding:'utf8'});assert.equal(r.status,0,r.stderr)}
 let requests=[];global.fetch=async(url)=>{requests.push(String(url));return new Response(samples[String(url).includes('KJmTHSk3TjHp87WObL98')?0:1],{status:200,headers:{'content-type':'audio/mpeg'}})};
 const probe=file=>Number(spawnSync(ffprobe,['-v','error','-show_entries','format=duration','-of','csv=p=0',file],{encoding:'utf8'}).stdout);const svc=createService({root:path.join(root,'distinct-render'),provider:{isConfigured:()=>false,probeDuration:probe}});t.after(async()=>{await svc.close();global.fetch=oldFetch;if(oldKey===undefined)delete process.env.ELEVENLABS_API_KEY;else process.env.ELEVENLABS_API_KEY=oldKey});
 const data=input(9);data.uploadBackground=true;data.scenes[0].voice='eleven:KJmTHSk3TjHp87WObL98';data.scenes[1].voice='eleven:UsgbMVmY3U59ijwK5mdh';const p=svc.save('a',data,{screenshots:[file(fs.readFileSync(pic)),file(fs.readFileSync(pic))],background:[file(fs.readFileSync(bg),'bg.mp4','background')]});let job=await until(svc,svc.start('a',p.id,'voice',p.revision).id);assert.equal(job.status,'done',job.error);job=await until(svc,svc.start('a',p.id,'render',p.revision).id);assert.equal(job.status,'done',job.error);const output=svc.output('a',p.id,job.id);
 function zeroCrossings(at){const r=spawnSync(ffmpeg,['-v','error','-ss',String(at),'-i',output,'-t','0.25','-map','0:a:0','-f','s16le','-ac','1','-ar','8000','pipe:1']);assert.equal(r.status,0);let crossings=0,last=0;for(let i=0;i+1<r.stdout.length;i+=2){let v=r.stdout.readInt16LE(i);if((v>=0&&last<0)||(v<0&&last>=0))crossings++;last=v}return crossings}
 const a=zeroCrossings(.25),b=zeroCrossings(2.25);assert.ok(a>150&&b>a*1.65,`different scene tones expected: ${a}, ${b}`);assert.equal(requests.length,2);
});
test('mixed scene providers fail before any paid request when a required key is missing',async(t)=>{
 const oldKey=process.env.ELEVENLABS_API_KEY;delete process.env.ELEVENLABS_API_KEY;let calls=0;const provider={isConfigured:()=>true,probeDuration:()=>1,synthesizeSpeech:async()=>{calls++;return Buffer.from('audio')}};const svc=createService({root:path.join(root,'mixed-preflight'),provider});t.after(async()=>{await svc.close();if(oldKey!==undefined)process.env.ELEVENLABS_API_KEY=oldKey});const d=input(10);d.scenes[0].voice='vi-narrator';d.scenes[1].voice='eleven:KJmTHSk3TjHp87WObL98';const p=svc.save('a',d,{screenshots:[file(),file()]});const job=await until(svc,svc.start('a',p.id,'voice',p.revision).id);assert.equal(job.status,'failed');assert.match(job.error,/ELEVENLABS_API_KEY/);assert.equal(calls,0);
});
