'use strict';

const os = require('os');
const fs = require('fs');
const path = require('path');
const storage = require('../storage');
const governor = require('./job-resource-governor');
const mediaQueue = require('./media-task-queue');
const vietsub = require('./vietsub-background');
const remote = require('./remote-media-worker');
const { readDB } = require('../data/db');

const HISTORY_MAX = Math.max(24, Math.min(720, Number(process.env.QTB_MONITOR_HISTORY_POINTS || 180) || 180));
const history = [];
let cached = null;
let cachedAt = 0;
let inflight = null;

function n(v, d=0){ const x=Number(v); return Number.isFinite(x)?x:d; }
function iso(v=Date.now()){ return new Date(v).toISOString(); }
function ageMs(v){ const t=new Date(v||0).getTime(); return t?Math.max(0,Date.now()-t):Infinity; }
function disk(){
  try {
    if (typeof fs.statfsSync !== 'function') return null;
    const s=fs.statfsSync(storage.DATA_ROOT || process.cwd());
    const bs=n(s.bsize); const total=n(s.blocks)*bs; const free=n(s.bavail || s.bfree)*bs;
    return { totalBytes:total, freeBytes:free, usedBytes:Math.max(0,total-free), usedPct:total?Math.round((1-free/total)*1000)/10:0 };
  } catch (_) { return null; }
}
function core(){
  const r=governor.snapshot();
  const mem=process.memoryUsage();
  return {
    role:remote.role(), pid:process.pid, uptimeSeconds:Math.floor(process.uptime()), node:process.version,
    cpuCount:r.cpuCount, cpuLoadRatio:r.cpuLoadRatio, pressure:r.pressure, temperatureC:r.temperatureC,
    memoryUsedRatio:r.memoryUsedRatio, freeMemoryBytes:r.freeMemoryBytes, totalMemoryBytes:r.totalMemoryBytes,
    rssBytes:mem.rss, heapUsedBytes:mem.heapUsed, disk:disk(), sampledAt:iso()
  };
}
function recentJobHealth(){
  let jobs=[];
  try { jobs=Array.isArray(readDB().jobs)?readDB().jobs:[]; } catch (_) { jobs=[]; }
  const now=Date.now(); const day=24*3600*1000; const hour=3600*1000;
  const terminal=j=>['done','failed','cancelled'].includes(String(j.status||''));
  const in24=jobs.filter(j=>ageMs(j.completedAt||j.updatedAt||j.createdAt)<=day);
  const in1h=jobs.filter(j=>ageMs(j.completedAt||j.updatedAt||j.createdAt)<=hour);
  const failed24=in24.filter(j=>j.status==='failed').length; const done24=in24.filter(j=>j.status==='done').length;
  const failed1h=in1h.filter(j=>j.status==='failed').length;
  const stuck=jobs.filter(j=>!terminal(j) && ageMs(j.updatedAt||j.createdAt)>Math.max(15*60*1000,n(process.env.QTB_MONITOR_STUCK_JOB_MS,45*60*1000))).length;
  return { total:jobs.length, done24h:done24, failed24h:failed24, failed1h, stuck, successRate24h:(done24+failed24)?Math.round(done24/(done24+failed24)*1000)/10:100 };
}
function alerts(s){
  const out=[]; const push=(severity,code,message)=>out.push({severity,code,message});
  const c=s.core||{}; const d=c.disk||{}; const mq=s.queues?.media||{}; const vq=s.queues?.vietsub||{}; const j=s.jobs||{}; const w=s.worker||{};
  if (c.pressure==='critical') push('critical','CORE_RESOURCE_CRITICAL','Core đang ở mức tài nguyên critical.');
  else if (c.pressure==='high') push('high','CORE_RESOURCE_HIGH','Core đang chịu tải CPU/RAM cao.');
  if (n(d.usedPct)>=n(process.env.QTB_MONITOR_DISK_CRITICAL_PCT,95)) push('critical','DISK_CRITICAL',`Ổ dữ liệu đã dùng ${d.usedPct}%.`);
  else if (n(d.usedPct)>=n(process.env.QTB_MONITOR_DISK_WARN_PCT,85)) push('high','DISK_HIGH',`Ổ dữ liệu đã dùng ${d.usedPct}%.`);
  const maxq=Math.max(1,n(mq.maxQueue,1)); if(n(mq.queued)>=Math.max(10,Math.floor(maxq*.8))) push('high','MEDIA_QUEUE_HIGH',`Media queue đang có ${mq.queued}/${maxq} job.`);
  if(n(vq.queued||vq.queueLength)>=n(process.env.QTB_MONITOR_VIETSUB_QUEUE_WARN,12)) push('medium','VIETSUB_QUEUE_HIGH','Vietsub queue đang tăng cao.');
  if(j.failed1h>=n(process.env.QTB_MONITOR_FAILED_JOBS_1H,5)) push('high','JOB_FAILURE_SPIKE',`Có ${j.failed1h} job lỗi trong 1 giờ.`);
  if(j.stuck>0) push('high','STUCK_JOBS',`Có ${j.stuck} job có dấu hiệu bị kẹt.`);
  if(remote.role()==='core' && remote.enabled() && !w.ok) push('critical','REMOTE_WORKER_OFFLINE','Remote Media Worker không phản hồi.');
  if(remote.role()==='core' && !remote.enabled()) push('medium','REMOTE_WORKER_NOT_CONFIGURED','Core chưa cấu hình Remote Media Worker.');
  if(w.ok && w.resource?.pressure==='critical') push('critical','WORKER_RESOURCE_CRITICAL','Media Worker đang ở mức tài nguyên critical.');
  else if(w.ok && w.resource?.pressure==='high') push('high','WORKER_RESOURCE_HIGH','Media Worker đang chịu tải cao.');
  return out;
}
function historyPoint(s){
  return { at:s.checkedAt, coreCpu:n(s.core?.cpuLoadRatio), coreMem:n(s.core?.memoryUsedRatio), diskPct:n(s.core?.disk?.usedPct), mediaQueued:n(s.queues?.media?.queued), mediaActive:n(s.queues?.media?.active), workerOk:!!s.worker?.ok, failed1h:n(s.jobs?.failed1h) };
}
async function collect(force=false){
  const cacheMs=Math.max(3000,Math.min(60000,n(process.env.QTB_MONITOR_CACHE_MS,10000)));
  if(!force && cached && Date.now()-cachedAt<cacheMs) return cached;
  if(inflight) return inflight;
  inflight=(async()=>{
    const c=core(); const mq=mediaQueue.summary(); const vq=vietsub.queueSummary(); const jobs=recentJobHealth();
    let worker={ok:false,disabled:true,role:remote.role()};
    if(remote.enabled() && remote.role()==='core') worker=await remote.health();
    else if(['worker','all'].includes(remote.role())) worker={ok:true,local:true,role:remote.role(),resource:governor.snapshot(),capacity:governor.capacityPlan(),vietsubQueue:vq};
    const s={checkedAt:iso(),core:c,worker,queues:{media:mq,vietsub:vq},jobs,capacity:governor.capacityPlan()};
    s.alerts=alerts(s); s.status=s.alerts.some(a=>a.severity==='critical')?'critical':s.alerts.some(a=>a.severity==='high')?'degraded':'healthy';
    history.push(historyPoint(s)); if(history.length>HISTORY_MAX) history.splice(0,history.length-HISTORY_MAX);
    cached=s; cachedAt=Date.now(); return s;
  })().finally(()=>{inflight=null});
  return inflight;
}
function getHistory(){ return history.slice(); }
module.exports={collect,getHistory,alerts};
