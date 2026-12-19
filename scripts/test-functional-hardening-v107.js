'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const crypto=require('crypto');
const assert=require('assert');
let pass=0;
function ok(name,fn){try{fn();console.log('PASS',name);pass++;}catch(e){console.error('FAIL',name,'-',e.message);process.exitCode=1;}}
const root=path.resolve(__dirname,'..');
const video=fs.readFileSync(path.join(root,'server/routes/video60.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/creator-legacy.html'),'utf8');
const dl=fs.readFileSync(path.join(root,'server/routes/download.js'),'utf8');
const st=fs.readFileSync(path.join(root,'server/routes/storage-transfer.js'),'utf8');
const ruSrc=fs.readFileSync(path.join(root,'server/services/resumable-upload.js'),'utf8');
ok('Creator render accepts idempotency key',()=>{assert(video.includes("req.get('x-idempotency-key')"));assert(video.includes('findCreatorRenderByClientRequest'));assert(video.includes('clientRequestId:clientRequestId||null'));});
ok('Creator client reuses pending request key',()=>{assert(client.includes("headers:{'X-Idempotency-Key':requestKey}"));assert(client.includes("let pendingRenderRequestKey=''"));assert(client.includes("fd.append('clientRequestId'"));});
ok('Completed upload DELETE is protected',()=>{assert(st.includes("current.status==='complete'"));assert(st.includes('có thể đang được job khác sử dụng'));assert(ruSrc.includes("if(meta.status==='complete')return {...meta,protected:true}"));});
ok('Download retry reuses standing charge',()=>{assert(dl.includes('if(row.refunded){'));assert(dl.includes('retryReusedCharge:!row.refunded'));assert(dl.includes('recharged'));});
ok('Download retry still rolls back active charge when enqueue fails',()=>{assert(dl.includes('refundDownload(row.userId,sourceId,Number(row.coinCost||0),queued.error)'));});

ok('Coin ledger rejects conflicting replay and dedupes same replay',()=>{
  const ledger=require(path.join(root,'server/services/coin-ledger.js'));
  const db={users:{u1:{balance:20}},coinLedger:[]};
  const a=ledger.chargeCoin(db,{userId:'u1',amount:5,feature:'test',type:'charge',sourceId:'job1'});
  const b=ledger.chargeCoin(db,{userId:'u1',amount:5,feature:'test',type:'charge',sourceId:'job1'});
  const c=ledger.chargeCoin(db,{userId:'u1',amount:6,feature:'test',type:'charge',sourceId:'job1'});
  assert(a.ok&&a.applied&&db.users.u1.balance===15);assert(b.ok&&!b.applied&&b.duplicate);assert(!c.ok&&c.conflict);assert.strictEqual(db.users.u1.balance,15);
});

ok('Resumable completed file survives internal cancel',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-upload-v107-'));
  process.env.DATA_DIR=tmp;
  const storagePath=path.join(root,'server/storage.js');
  const uploadPath=path.join(root,'server/services/resumable-upload.js');
  delete require.cache[require.resolve(storagePath)]; delete require.cache[require.resolve(uploadPath)];
  const upload=require(uploadPath);
  const body=Buffer.from('functional-hardening-upload');
  const hash=crypto.createHash('sha256').update(body).digest('hex');
  const m=upload.create('u1',{name:'sample.mp4',size:body.length,mime:'video/mp4',sha256:hash,chunkSize:1024*1024});
  const cp=upload.chunkPath('u1',m.id,0);fs.mkdirSync(path.dirname(cp),{recursive:true});fs.writeFileSync(cp,body);upload.markChunk('u1',m.id,0,body.length,hash);
  const done=upload.complete('u1',m.id);assert(fs.existsSync(done.finalPath));
  const cancelled=upload.cancel('u1',m.id);assert(cancelled.protected===true);assert(fs.existsSync(done.finalPath));
  fs.rmSync(tmp,{recursive:true,force:true});
});

if(!process.exitCode)console.log(`Functional Hardening v1.0.7: ${pass}/7 PASS`);
