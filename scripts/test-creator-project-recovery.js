'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-creator-v123-'));process.env.DATA_DIR=temp;process.env.NODE_ENV='development';
const {createStore}=require('../server/services/creator-project-media');
const png=path.join(temp,'a.png');fs.writeFileSync(png,Buffer.from('89504e470d0a1a0a0000000000000000','hex'));
const src={path:png,name:'ảnh.png',mime:'image/png'};let index=0;
const store=options=>createStore({root:path.join(temp,'store-'+(++index)),...options});
test.after(async()=>{await require('../server/services/reference-ai').close();await require('../server/services/reference-analysis').close();await require('../server/services/threads-projects').close();fs.rmSync(temp,{recursive:true,force:true})});
test('durable Files survive resumable purge and service recreation; content dedup keeps aliases',async()=>{
 const root=path.join(temp,'durable'),s=createStore({root}),a=await s.ingest('project-a',src),b=await s.ingest('project-a',src,{name:'đổi tên.png',lastModified:7});assert.equal(a.id,b.id);assert.equal(b.name,'đổi tên.png');assert.equal(s.list('project-a').length,1);
 const copy=path.join(temp,'copy.png');fs.copyFileSync(png,copy);const c=await s.ingest('project-a',{...src,path:copy});fs.unlinkSync(copy);assert.ok(fs.existsSync(createStore({root}).read('project-a',c.id).path));
});
test('invalid media, path IDs, missing Files and cross-project references are refused',async()=>{
 const s=store(),a=await s.ingest('project-a',src);assert.equal(s.read('project-b',a.id),null);assert.equal(s.read('../escape',a.id),null);
 assert.throws(()=>s.validate('project-b',{source:null,reference:null,quick:null,renderSource:null,media:[a]}));assert.throws(()=>s.validate('project-a',{source:a,media:[]}));
 const bad=path.join(temp,'bad.png');fs.writeFileSync(bad,'<script>alert(1)</script>');await assert.rejects(s.ingest('project-a',{...src,path:bad}));await assert.rejects(s.ingest('../escape',src));
});
test('concurrent imports obey quota; duplicate bytes do not count twice',async()=>{
 const s=store({maxCount:1}),results=await Promise.all([s.ingest('project-a',src),s.ingest('project-a',src)]);assert.equal(results[0].id,results[1].id);
 const other=path.join(temp,'other.png');fs.writeFileSync(other,Buffer.concat([fs.readFileSync(png),Buffer.from([1])]));await assert.rejects(s.ingest('project-a',{...src,path:other}),e=>e.status===413);
 const small=store({maxTotalBytes:1});await assert.rejects(small.ingest('project-a',src),e=>e.status===413);
});
test('deleting/losing access during hashing cannot leave an imported file',async()=>{
 const s=store();let count=0;await assert.rejects(s.ingest('project-a',src,{guard:()=>{if(++count===2)throw Error('access revoked')}}));assert.equal(s.list('project-a').length,0);
});
test('duplicate remains usable after deleting original; metadata points at the new project',async()=>{
 const s=store(),a=await s.ingest('project-a',src);s.duplicate('project-a','project-b');s.remove('project-a');assert.deepEqual(fs.readFileSync(s.read('project-b',a.id).path),fs.readFileSync(png));assert.equal(s.read('project-b',a.id).projectId,'project-b');s.remove('project-b');assert.equal(s.read('project-b',a.id),null);
});
test('untrusted MIME cannot turn a project upload into same-origin HTML',async()=>{const s=store(),a=await s.ingest('project-a',{...src,mime:'text/html'});assert.equal(a.mime,'image/png')});
test('manifest preserves B-roll order, names and holes are rejected',async()=>{
 const s=store(),a=await s.ingest('project-a',src);const out=s.validate('project-a',{media:[{...a,name:'Hai'},{...a,name:'Một'}]});assert.deepEqual(out.media.map(m=>m.name),['Hai','Một']);assert.throws(()=>s.validate('project-a',{media:[null]}));assert.throws(()=>s.validate('project-a',{media:Array(21).fill(a)}));
});
test('HTTP project save is private, revision checked and replay safe; files are workspace protected',async(t)=>{
 const express=require('express'),router=require('../server/routes/video60'),platform=require('../server/services/workspace-platform'),resumable=require('../server/services/resumable-upload');
 const app=express();app.use(express.json({limit:'3mb'}));app.use((req,res,next)=>{if(req.headers['x-owner'])req.user={userId:req.headers['x-owner']};next()});app.use('/api/video60',router);
 const server=await new Promise((resolve,reject)=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));s.once('error',reject)});t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()}));const base=`http://127.0.0.1:${server.address().port}/api/video60`;
 async function call(route,{owner='alice',method='GET',body}={}){const r=await fetch(base+route,{method,headers:{'Content-Type':'application/json','x-owner':owner},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json().catch(()=>null)}}
 const snap={version:2,data:{plan:{scenes:[]},projectFiles:null}},body={projectId:'http-project',name:'Bản riêng',snapshot:snap,baseRevision:0,saveId:'a'.repeat(32)};
 let result=await call('/project/save',{method:'POST',body});assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.data.revision,1);
 assert.equal((await call('/project/save',{method:'POST',body})).data.revision,1);assert.equal((await call('/project/save',{method:'POST',body:{...body,name:'Nội dung khác'}})).status,409);
 assert.equal((await call('/project/http-project',{owner:'bob'})).status,403);assert.equal((await call('/project/save',{owner:'bob',method:'POST',body})).status,403);
 assert.equal((await call('/project/save',{method:'POST',body:{...body,saveId:'b'.repeat(32)}})).status,409);assert.equal((await call('/project/save',{method:'POST',body:{...body,baseRevision:undefined,saveId:'c'.repeat(32)}})).status,409);
 const session=(await call('/project-session')).data;assert.match(session.ownerKey,/^[a-f0-9]{32}$/);
 const upload=resumable.create('alice',{name:'a.png',size:fs.statSync(png).size,mime:'image/png'});fs.copyFileSync(png,resumable.chunkPath('alice',upload.id,0));resumable.markChunk('alice',upload.id,0,fs.statSync(png).size);const shared=resumable.complete('alice',upload.id);
 assert.equal((await call('/project/http-project/files/import',{owner:'bob',method:'POST',body:{sourceRef:shared.ref}})).status,403);
 const media=await call('/project/http-project/files/import',{method:'POST',body:{sourceRef:shared.ref}});assert.equal(media.status,201,JSON.stringify(media));
 assert.equal((await call('/project/http-project/files/'+media.data.asset.id,{owner:'bob'})).status,403);
 const manifest={media:[media.data.asset]},saved=await call('/project/save',{method:'POST',body:{...body,saveId:'d'.repeat(32),baseRevision:1,snapshot:{...snap,data:{projectFiles:manifest}}}});assert.equal(saved.status,200,JSON.stringify(saved));
 const copy=await call('/project/http-project/duplicate',{method:'POST',body:{}});assert.equal(copy.status,201,JSON.stringify(copy));assert.equal((await call('/project/http-project',{method:'DELETE'})).status,200);
 const file=await fetch(base+'/project/'+copy.data.projectId+'/files/'+media.data.asset.id,{headers:{'x-owner':'alice'}});assert.equal(file.status,200);assert.match(file.headers.get('cache-control'),/no-store/);assert.deepEqual(Buffer.from(await file.arrayBuffer()),fs.readFileSync(png));
 assert.equal((await call('/project/save',{method:'POST',body:{...body,saveId:'e'.repeat(32),baseRevision:2}})).status,409);
 process.env.NODE_ENV='production';assert.equal((await call('/project-session',{owner:''})).status,401);process.env.NODE_ENV='development';
});
