'use strict';

const startedAt = Date.now();
let draining = false;
let drainReason = null;
let drainStartedAt = null;
let activeRequests = 0;

function beginDrain(reason='deploy') {
  if (!draining) {
    draining = true;
    drainReason = String(reason || 'deploy').slice(0,120);
    drainStartedAt = new Date().toISOString();
  }
  return status();
}
function isDraining(){ return draining; }
function requestTracker(req,res,next){
  activeRequests += 1;
  let done=false;
  const finish=()=>{ if(done)return; done=true; activeRequests=Math.max(0,activeRequests-1); };
  res.once('finish',finish); res.once('close',finish);
  next();
}
function heavyJobGate(req,res,next){
  if (!draining) return next();
  const method=String(req.method||'GET').toUpperCase();
  if (!['POST','PUT','PATCH'].includes(method)) return next();
  const p=String(req.path||'').toLowerCase();
  if (/cancel|stop|status|health/.test(p)) return next();
  res.setHeader('Retry-After','10');
  return res.status(503).json({success:false,error:'Máy chủ đang chuyển phiên bản. Tác vụ mới tạm dừng, hãy thử lại sau.',draining:true});
}
function workload(){
  let media={active:0,queued:0}, vietsub={active:0,queued:0};
  try { media=require('./media-task-queue').summary(); } catch(_){}
  try { vietsub=require('./vietsub-background').queueSummary(); } catch(_){}
  return {media:{active:Number(media.active||0),queued:Number(media.queued||0)},vietsub:{active:Number(vietsub.active||0),queued:Number(vietsub.queued||0)}};
}
function status(){
  const jobs=workload();
  return {ready:!draining,draining,drainReason,drainStartedAt,startedAt:new Date(startedAt).toISOString(),uptimeSeconds:Math.floor((Date.now()-startedAt)/1000),activeRequests,jobs};
}
function activeJobCount(){ const x=workload(); return x.media.active+x.vietsub.active; }
function pendingJobCount(){ const x=workload(); return x.media.active+x.media.queued+x.vietsub.active+x.vietsub.queued; }
async function waitForDrain({timeoutMs=30000,pollMs=250}={}){
  const deadline=Date.now()+Math.max(1000,Number(timeoutMs)||30000);
  while(Date.now()<deadline){
    if(activeRequests<=0 && pendingJobCount()<=0) return {drained:true,...status()};
    await new Promise(r=>setTimeout(r,Math.max(50,Number(pollMs)||250)));
  }
  return {drained:false,timeout:true,...status()};
}
module.exports={beginDrain,isDraining,requestTracker,heavyJobGate,status,activeJobCount,pendingJobCount,waitForDrain};
