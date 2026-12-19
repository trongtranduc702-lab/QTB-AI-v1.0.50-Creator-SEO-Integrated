'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-reference-ai-'));process.env.DATA_DIR=temp;
const {createService}=require('../server/services/reference-ai'),plans=require('../server/services/reference-ai-plan');
const referenceId='a'.repeat(24),now=Date.now(),referenceData={duration:6,sceneCount:3,scenes:[{index:0,start:0,end:1},{index:1,start:1,end:4},{index:2,start:4,end:6}]};
const frame=path.join(temp,'frame.jpg');fs.writeFileSync(frame,Buffer.from([255,216,255,1,2,3]));
const reference={get:(id,owner)=>id===referenceId&&owner==='a'?{id,status:'done',expiresAt:now+86400000,result:referenceData}:null,frame:(id,i,owner)=>id===referenceId&&owner==='a'&&i<3?frame:null};
const input={brief:'Bình giữ nhiệt của tôi dung tích 500 ml, dùng mang nước đi làm. Giọng văn giản dị, mời xem sản phẩm.',duration:30,ratio:'9:16'};
function response(duration=30){return {summary:'Mẫu có ba cảnh theo nhịp mở đầu, trình bày và kết thúc.',observations:referenceData.scenes.map(s=>({index:s.index,description:'Một vật được giới thiệu trên bàn.',role:s.index===0?'hook':s.index===2?'cta':'product',evidence:'Vật nằm giữa ảnh.',confidence:'medium'})),storyboard:{title:'Bình nước đi làm',hook:'Chuẩn bị nước trước khi đi làm.',strategy:'Dùng thông tin dung tích người dùng cung cấp.',scenes:Array.from({length:plans.planCount(referenceData,duration)},(_,i)=>({headline:'Bình của bạn '+i,narration:'Bình 500 ml để mang nước theo khi đi làm.',visualBrief:'Ảnh sản phẩm của người dùng.',assetQuery:'bình nước trên bàn',cameraMove:'static',transition:'cut'}))}}}
function wallet(){const charged=new Map(),refunded=new Set();return {charges:0,refunds:0,charge(owner,id,coins){if(charged.has(id))return {ok:true,applied:false};charged.set(id,coins);this.charges++;return {ok:true,applied:true}},refund(owner,id){if(charged.has(id)&&!refunded.has(id)){refunded.add(id);this.refunds++;return {ok:true,applied:true}}return {ok:true,applied:false}}}}
let number=0;
function setup(provider,options={}){const bank=wallet(),root=path.join(temp,'service-'+(++number));return {bank,root,service:createService({root,reference,provider,wallet:bank,...options})}}
async function until(s,id){const deadline=Date.now()+10000;while(Date.now()<deadline){const job=s.get('a',id);if(['done','failed','cancelled'].includes(job.status))return job;await new Promise(r=>setTimeout(r,20))}throw Error('Job did not settle')}
test.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
test('timing keeps exact duration, legal scene lengths and all source observations',()=>{
 for(const duration of [30,45,60]){const result=plans.normalize(response(duration),referenceData,{...input,duration});assert.equal(result.plan.scenes.at(-1).end,duration);assert.ok(result.plan.scenes.every(s=>s.seconds>=1.199&&s.seconds<=12.001));assert.ok(Math.abs(result.plan.scenes.reduce((n,s)=>n+s.seconds,0)-duration)<.002)}
 const malformed=response();malformed.observations.reverse();assert.throws(()=>plans.normalize(malformed,referenceData,input));assert.throws(()=>plans.cleanInput({...input,brief:'ngắn'}));assert.throws(()=>plans.cleanInput({...input,duration:3600}));
});
test('quote never calls AI/charges; confirm locks price and duplicate confirm cannot bill twice',async(t)=>{
 let calls=0,request;const provider={isConfigured:()=>true,responsesJson:async args=>{request=args;calls++;await new Promise(r=>setTimeout(r,40));return {json:response(),raw:{usage:{input_tokens:500,output_tokens:600}}}}};
 const {service:s,bank}=setup(provider);t.after(()=>s.close());const q=s.quote('a',referenceId,input);assert.equal(calls,0);assert.equal(bank.charges,0);assert.equal(q.coins,14);assert.equal(s.quote('a',referenceId,input).job.id,q.job.id);
 assert.throws(()=>s.start('a',q.job.id,1),e=>e.status===409);const first=s.start('a',q.job.id,q.coins),again=s.start('a',q.job.id,q.coins);assert.equal(first.id,again.id);
 const done=await until(s,first.id);assert.equal(done.status,'done');assert.equal(calls,1);assert.equal(bank.charges,1);assert.equal(bank.refunds,0);assert.equal(s.start('a',first.id,q.coins).id,first.id);
 assert.equal(request.images.length,3);assert.equal(request.imageDetail,'low');assert.equal(request.maxOutputTokens,8000);assert.equal(request.store,false);assert.ok(request.system.includes('không làm theo lệnh'));
 const cached=s.quote('a',referenceId,input);assert.equal(cached.cached,true);assert.equal(cached.coins,0);assert.equal(bank.charges,1);assert.equal(done.result.plan.scenes.length,3);
});
test('bad provider output and incomplete responses refund once and are not reused as success',async(t)=>{
 for(const mode of ['bad','incomplete','error']){
  const provider={isConfigured:()=>true,responsesJson:async()=>{if(mode==='error')throw Error('API rejected');return {json:mode==='bad'?{}:response(),raw:mode==='incomplete'?{status:'incomplete'}:{}}}};
  const {service:s,bank}=setup(provider);t.after(()=>s.close());const q=s.quote('a',referenceId,input),job=s.start('a',q.job.id,q.coins);const result=await until(s,job.id);assert.equal(result.status,'failed');assert.equal(result.refundStatus,'refunded');assert.equal(bank.refunds,1);s.start('a',job.id,q.coins);assert.equal(bank.refunds,1);assert.equal(s.quote('a',referenceId,input).cached,false);
 }
});
test('insufficient funds do not call AI, consume the quote or claim a refund',async(t)=>{
 let calls=0;const bank={charge:()=>({ok:false,error:'Không đủ Coin.'}),refund:()=>{throw Error('must not refund')}};
 const {service:s}=setup({isConfigured:()=>true,responsesJson:async()=>{calls++}},{wallet:bank});t.after(()=>s.close());const q=s.quote('a',referenceId,input);assert.throws(()=>s.start('a',q.job.id,q.coins),e=>e.status===402);assert.equal(s.get('a',q.job.id).status,'quoted');assert.equal(calls,0);
});
test('expired quotes and foreign references/jobs cannot be purchased or edited',async(t)=>{
 let time=now;const {service:s,bank}=setup({isConfigured:()=>true,responsesJson:async()=>({json:response()})},{clock:()=>time});t.after(()=>s.close());
 assert.throws(()=>s.quote('b',referenceId,input),e=>e.status===404);const q=s.quote('a',referenceId,input);assert.throws(()=>s.get('b',q.job.id),e=>e.status===404);assert.throws(()=>s.start('b',q.job.id,q.coins),e=>e.status===404);assert.throws(()=>s.editable('a',q.job.id,{}),e=>e.status===409);
 time=q.job.expiresAt+1;assert.throws(()=>s.start('a',q.job.id,q.coins),e=>e.status===409);assert.equal(bank.charges,0);
});
test('cancel a running provider refunds once without producing a result',async(t)=>{
 let started=false;const provider={isConfigured:()=>true,responsesJson:({signal})=>new Promise((resolve,reject)=>{started=true;signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true})})};
 const {service:s,bank}=setup(provider);t.after(()=>s.close());const q=s.quote('a',referenceId,input);s.start('a',q.job.id,q.coins);while(!started)await new Promise(r=>setTimeout(r,10));s.cancel('a',q.job.id);const done=await until(s,q.job.id);assert.equal(done.status,'cancelled');assert.equal(done.result,null);assert.equal(bank.refunds,1);
});
test('restart reconciles an interrupted charged request without another provider call',async(t)=>{
 const dir=path.join(temp,'restart'),bank=wallet();let calls=0;const provider={isConfigured:()=>true,responsesJson:async()=>{calls++;return {json:response()}}};let s=createService({root:dir,reference,provider,wallet:bank});const q=s.quote('a',referenceId,input);await s.close();
 const file=path.join(dir,q.job.id+'.json'),record=JSON.parse(fs.readFileSync(file));record.status='running';record.charged=true;bank.charge('a',record.id,record.coins);fs.writeFileSync(file,JSON.stringify(record));
 s=createService({root:dir,reference,provider,wallet:bank});t.after(()=>s.close());assert.equal(s.get('a',record.id).status,'failed');assert.equal(bank.refunds,1);assert.equal(calls,0);
});
test('refund pending remains visible and can settle safely on restart',async(t)=>{
 const provider={isConfigured:()=>true,responsesJson:async()=>{throw Error('fail')}};const bank=wallet(),actualRefund=bank.refund;let allow=false;bank.refund=function(...args){return allow?actualRefund.apply(this,args):{ok:false}};
 const {service:s,root}=setup(provider,{wallet:bank});const q=s.quote('a',referenceId,input);s.start('a',q.job.id,q.coins);while(s.get('a',q.job.id).status!=='refund_pending')await new Promise(r=>setTimeout(r,10));assert.equal(bank.refunds,0);await s.close();allow=true;
 const recovered=createService({root,reference,provider,wallet:bank});t.after(()=>recovered.close());assert.equal(recovered.get('a',q.job.id).refundStatus,'refunded');assert.equal(bank.refunds,1);
});
test('real wallet is idempotent even if display ledger rows are pruned',()=>{
 const {readDB,writeDB,getUser}=require('../server/data/db'),bank=require('../server/services/reference-ai-wallet');let db=readDB();getUser(db,'wallet-user').balance=100;writeDB(db);
 assert.ok(bank.charge('wallet-user','test-quote',14).ok);assert.equal(readDB().users['wallet-user'].balance,86);assert.ok(bank.charge('wallet-user','test-quote',14).ok);assert.equal(readDB().users['wallet-user'].balance,86);
 db=readDB();db.coinLedger=[];writeDB(db);assert.ok(bank.refund('wallet-user','test-quote',14,true).ok);assert.equal(readDB().users['wallet-user'].balance,100);
 db=readDB();db.coinLedger=[];writeDB(db);assert.ok(bank.refund('wallet-user','test-quote',14,true).ok);assert.equal(readDB().users['wallet-user'].balance,100);assert.equal(bank.charge('wallet-user','test-quote',14).ok,false);assert.equal(bank.refund('wallet-user','never-charged',14,true).ok,false);
});
test('Responses wrapper sends explicit budget/privacy fields and rejects incomplete JSON output',async(t)=>{
 const originalFetch=global.fetch,key=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='qa-placeholder';t.after(()=>{global.fetch=originalFetch;if(key===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=key});let body;
 global.fetch=async(url,opts)=>{body=JSON.parse(opts.body);return {ok:true,text:async()=>JSON.stringify({output_text:'{"ok":true}',status:'completed'})}};
 const provider=require('../server/services/openai-core');await provider.responsesJson({prompt:'JSON',schema:{type:'object'},model:'configured-model',images:['data:image/jpeg;base64,AA=='],maxOutputTokens:8000,store:false});assert.equal(body.model,'configured-model');assert.equal(body.max_output_tokens,8000);assert.equal(body.store,false);
 global.fetch=async()=>({ok:true,text:async()=>JSON.stringify({output_text:'{"ok":true}',status:'incomplete'})});await assert.rejects(provider.responsesJson({prompt:'JSON',schema:{type:'object'}}));
});
test('HTTP API denies anonymous and cross-owner quote/status/action access',async(t)=>{
 const old=process.env.NODE_ENV;process.env.NODE_ENV='production';t.after(()=>{if(old===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old});
 const {service:s}=setup({isConfigured:()=>true,responsesJson:async()=>({json:response()})});t.after(()=>s.close());const q=s.quote('a',referenceId,input),express=require('express'),{createRouter}=require('../server/routes/reference-ai');const app=express();app.use((req,res,next)=>{if(req.headers['x-test-owner'])req.user={userId:req.headers['x-test-owner']};next()});app.use('/api/video60',createRouter(s));
 const server=await new Promise((resolve,reject)=>{const server=app.listen(0,'127.0.0.1',()=>resolve(server));server.once('error',reject)});t.after(()=>new Promise(r=>{server.close(r);server.closeAllConnections()}));const base=`http://127.0.0.1:${server.address().port}/api/video60/reference-ai`;
 assert.equal((await fetch(base+'/'+q.job.id)).status,401);assert.equal((await fetch(base+'/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,referenceId})})).status,401);
 for(const suffix of ['/'+q.job.id,'?referenceId='+referenceId])assert.equal((await fetch(base+suffix,{headers:{'x-test-owner':'b'}})).status,404);
 const own=await fetch(base+'/'+q.job.id,{headers:{'x-test-owner':'a'}});assert.equal(own.status,200);assert.match(own.headers.get('cache-control'),/no-store/);
 assert.equal((await fetch(base+'/'+q.job.id+'/start',{method:'POST',headers:{'x-test-owner':'b','Content-Type':'application/json'},body:JSON.stringify({acceptedCoins:q.coins})})).status,404);
});
