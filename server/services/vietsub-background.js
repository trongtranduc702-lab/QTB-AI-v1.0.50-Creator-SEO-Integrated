const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { VIETSUB_JOBS_DIR, PROJECT_ROOT } = require('../storage');
const { readDB, writeDB } = require('../data/db');
const coinLedger = require('./coin-ledger');
const governor = require('./job-resource-governor');
const remoteWorker = require('./remote-media-worker');

const STATUS_FILE = 'job-status.json';
const PAYLOAD_FILE = 'job-payload.json';
const LOCK_FILE = 'job-worker.lock';

function validJobId(jobId) {
  return /^vs_[a-f0-9]{12}$/i.test(String(jobId || ''));
}

function jobDir(jobId) {
  if (!validJobId(jobId)) throw new Error('Mã tác vụ Vietsub không hợp lệ.');
  return path.join(VIETSUB_JOBS_DIR, jobId);
}

function statusPath(jobId) { return path.join(jobDir(jobId), STATUS_FILE); }
function payloadPath(jobId) { return path.join(jobDir(jobId), PAYLOAD_FILE); }
function lockPath(jobId) { return path.join(jobDir(jobId), LOCK_FILE); }

function atomicWriteJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (_) { return null; }
}

function readStatus(jobId) { return readJson(statusPath(jobId)); }
function readPayload(jobId) { return readJson(payloadPath(jobId)); }
function writePayload(jobId, payload) { atomicWriteJson(payloadPath(jobId), payload); }
function writeStatus(jobId, status) {
  const next = { ...status, id: jobId, updatedAt: new Date().toISOString() };
  atomicWriteJson(statusPath(jobId), next);
  return next;
}

function isPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; }
  catch (_) { return false; }
}

function configuredConcurrency() {
  const fixed = governor.configuredOrAuto('VIETSUB_WORKER_CONCURRENCY');
  if (fixed != null) return Math.min(8, Math.max(1, fixed));
  return governor.recommendedConcurrency('vietsub', { minimum:1, maximum:8, fallback:1 });
}
function effectiveConcurrency() { return governor.adaptiveLimit(configuredConcurrency()).effective; }
function perUserConcurrency() { return governor.perUserLimit('vietsub', 1); }
function timeoutMs() { return governor.timeoutMs('vietsub', 90); }
function retryPolicy() { return governor.retryPolicy('vietsub', { maxAttempts:3, baseDelayMs:5000, maxDelayMs:120000 }); }
function ownerIdFor(jobId, status) {
  const payload=readPayload(jobId);
  return String((status&&status.userId)||(payload&&payload.userId)||'');
}
function activeWorkerCountForUser(userId) {
  const uid=String(userId||''); if(!uid)return 0; let count=0;
  for(const id of listStateJobIds()) { const st=readStatus(id); if(st&&ownerIdFor(id,st)===uid&&st.workerPid&&isPidAlive(st.workerPid)&&['queued','running','processing'].includes(st.status))count+=1; }
  return count;
}
function refundTimedOut(status, jobId, note) {
  const uid=ownerIdFor(jobId,status), amount=Number(status&&status.coinCost||readPayload(jobId)?.cost||0);
  if(!uid||!amount)return {ok:false};
  const db=readDB(); const r=coinLedger.refundCoin(db,{userId:uid,amount,feature:'vietsub',type:'refund',sourceId:jobId,title:'Hoàn Coin Vietsub lỗi',note}); if(r.ok)writeDB(db); return r;
}

function listStateJobIds() {
  fs.mkdirSync(VIETSUB_JOBS_DIR, { recursive: true });
  return fs.readdirSync(VIETSUB_JOBS_DIR).filter(validJobId);
}

function activeWorkerCount() {
  let count = 0;
  for (const id of listStateJobIds()) {
    const status = readStatus(id);
    if (status && status.workerPid && isPidAlive(status.workerPid) && ['queued', 'running', 'processing'].includes(status.status)) count += 1;
  }
  return count;
}

function startJob(jobId, options = {}) {
  if (!options.forceLocal && remoteWorker.role() === 'core' && !remoteWorker.enabled()) {
    const current = readStatus(jobId) || {};
    writeStatus(jobId, { ...current, status:'queued', workerPid:null, remoteWorker:true, workerDispatchError:'Core mode đang chờ QTB_MEDIA_WORKER_URL.', queuedAt:current.queuedAt || new Date().toISOString() });
    return { ok:true, queued:true, remote:true, workerUnavailable:true };
  }
  if (!options.forceLocal && remoteWorker.enabled() && remoteWorker.role() !== 'worker') {
    const current = readStatus(jobId) || {};
    if (!options.force && ['done','failed','cancelled'].includes(current.status)) return { ok:false, error:'Tác vụ đã kết thúc.' };
    writeStatus(jobId, { ...current, status:'queued', workerPid:null, remoteWorker:true, queuedAt:current.queuedAt || new Date().toISOString() });
    remoteWorker.startVietsub(jobId, { force:!!options.force }).then((result) => {
      if (!result || !result.ok) {
        const latest = readStatus(jobId) || current;
        writeStatus(jobId, { ...latest, status:'queued', workerPid:null, remoteWorker:true, workerDispatchError:String(result?.error || 'Worker không phản hồi.'), nextAttemptAt:new Date(Date.now()+5000).toISOString() });
      } else {
        const latest = readStatus(jobId) || current;
        writeStatus(jobId, { ...latest, remoteWorker:true, workerDispatchError:null, remoteWorkerDispatchedAt:new Date().toISOString() });
      }
    }).catch((error) => {
      const latest = readStatus(jobId) || current;
      writeStatus(jobId, { ...latest, status:'queued', workerPid:null, remoteWorker:true, workerDispatchError:String(error?.message || error), nextAttemptAt:new Date(Date.now()+5000).toISOString() });
    });
    return { ok:true, queued:true, remote:true };
  }
  const payload = readPayload(jobId);
  if (!payload) return { ok: false, error: 'Thiếu dữ liệu tác vụ nền.' };

  const current = readStatus(jobId) || {};
  if (!options.force && ['done', 'failed', 'cancelled'].includes(current.status)) {
    return { ok: false, error: 'Tác vụ đã kết thúc.' };
  }
  if (!options.force && current.workerPid && isPidAlive(current.workerPid)) {
    return { ok: true, alreadyRunning: true, pid: current.workerPid };
  }

  if (!options.ignoreLimit && (activeWorkerCount() >= effectiveConcurrency() || activeWorkerCountForUser(ownerIdFor(jobId,current)) >= perUserConcurrency())) {
    writeStatus(jobId, {
      ...current,
      status: 'queued',
      workerPid: null,
      queuedAt: current.queuedAt || new Date().toISOString(),
      recovered: !!options.recovered || !!current.recovered
    });
    return { ok: true, queued: true };
  }

  try { fs.unlinkSync(lockPath(jobId)); } catch (_) {}
  writeStatus(jobId, {
    ...current,
    status: 'queued',
    workerPid: null,
    queuedAt: current.queuedAt || new Date().toISOString(),
    recovered: !!options.recovered || !!current.recovered,
    nextAttemptAt: current.nextAttemptAt || null
  });
  const workerScript = path.join(PROJECT_ROOT, 'server', 'workers', 'vietsub-job.js');
  const child = spawn(process.execPath, [workerScript, jobId], {
    cwd: PROJECT_ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, QTB_VIETSUB_WORKER: '1' }
  });
  child.unref();
  const latest = readStatus(jobId) || current;
  writeStatus(jobId, {
    ...latest,
    workerPid: child.pid,
    queuedAt: latest.queuedAt || new Date().toISOString(),
    recovered: !!options.recovered || !!latest.recovered,
    timeoutAt: new Date(Date.now()+timeoutMs()).toISOString(),
    nextAttemptAt: null,
    resourcePressure: governor.snapshot().pressure
  });
  return { ok: true, pid: child.pid };
}

function startQueuedJobs(options = {}) {
  const limit = effectiveConcurrency();
  let active = activeWorkerCount();
  const summary = { started: 0, active, limit, baseConcurrency:configuredConcurrency(), perUserConcurrency:perUserConcurrency(), errors: 0 };
  const nowMs=Date.now();
  const queued = listStateJobIds()
    .map((id) => ({ id, status: readStatus(id), payload:readPayload(id) }))
    .filter((item) => item.status && item.status.status === 'queued' && !(item.status.workerPid && isPidAlive(item.status.workerPid)))
    .filter((item) => !item.status.nextAttemptAt || new Date(item.status.nextAttemptAt).getTime() <= nowMs)
    .sort((a, b) => new Date(a.status.queuedAt || a.status.createdAt || 0) - new Date(b.status.queuedAt || b.status.createdAt || 0));

  const groups=new Map();
  for(const item of queued){ const uid=String(item.status.userId||item.payload?.userId||'__anonymous__'); if(!groups.has(uid))groups.set(uid,[]); groups.get(uid).push(item); }
  const owners=[...groups.keys()];
  let cursor=0, guard=0;
  while(active<limit && owners.length && guard<queued.length*4+8){
    guard+=1;
    const uid=owners[cursor%owners.length]; cursor+=1;
    const list=groups.get(uid)||[];
    if(!list.length)continue;
    if(uid!=='__anonymous__' && activeWorkerCountForUser(uid)>=perUserConcurrency())continue;
    const item=list.shift();
    try {
      const result = startJob(item.id, { ignoreLimit: true, recovered: !!options.recovered });
      if (result.ok && !result.alreadyRunning) { summary.started += 1; active += 1; }
    } catch (_) { summary.errors += 1; }
  }
  summary.active = active;
  summary.resource=governor.adaptiveLimit(configuredConcurrency());
  return summary;
}



function queuePosition(jobId) {
  const queued = listStateJobIds()
    .map((id) => ({ id, status: readStatus(id) }))
    .filter((item) => item.status && item.status.status === 'queued' && !(item.status.workerPid && isPidAlive(item.status.workerPid)))
    .sort((a, b) => new Date(a.status.queuedAt || a.status.createdAt || 0) - new Date(b.status.queuedAt || b.status.createdAt || 0));
  const idx = queued.findIndex((item) => item.id === jobId);
  return idx >= 0 ? idx + 1 : null;
}
function queueSummary() {
  const queued = listStateJobIds().map((id)=>({id,status:readStatus(id)})).filter((item)=>item.status&&item.status.status==='queued'&&!(item.status.workerPid&&isPidAlive(item.status.workerPid)));
  const resource=governor.adaptiveLimit(configuredConcurrency()); return { active:activeWorkerCount(), queued:queued.length, concurrency:configuredConcurrency(), effectiveConcurrency:resource.effective, perUserConcurrency:perUserConcurrency(), resource };
}

function cancelJob(jobId, options = {}) {
  if (!options.forceLocal && remoteWorker.enabled() && remoteWorker.role() !== 'worker') {
    remoteWorker.cancelVietsub(jobId).catch(() => {});
  }
  const current = readStatus(jobId);
  if (!current) return { ok:false, error:'Không tìm thấy tác vụ nền.' };
  if (['done','failed','cancelled'].includes(current.status)) return { ok:true, status:current };
  if (current.workerPid && isPidAlive(current.workerPid)) {
    try { process.kill(Number(current.workerPid), 'SIGTERM'); } catch (_) {}
  }
  try { fs.unlinkSync(lockPath(jobId)); } catch (_) {}
  const next = writeStatus(jobId, {
    ...current,
    status:'cancelled',
    workerPid:null,
    error:null,
    cancelledAt:new Date().toISOString(),
    completedAt:new Date().toISOString()
  });
  return { ok:true, status:next };
}

function recoverPendingJobs() {
  fs.mkdirSync(VIETSUB_JOBS_DIR, { recursive: true });
  const summary = { found: 0, restarted: 0, queued: 0, skippedAlive: 0, errors: 0 };
  for (const name of listStateJobIds()) {
    const dir = path.join(VIETSUB_JOBS_DIR, name);
    if (!fs.existsSync(path.join(dir, PAYLOAD_FILE))) continue;
    const status = readStatus(name);
    if (!status || !['queued', 'running', 'processing'].includes(status.status)) continue;
    summary.found += 1;
    if (status.workerPid && isPidAlive(status.workerPid)) {
      summary.skippedAlive += 1;
      continue;
    }
    try {
      try { fs.unlinkSync(lockPath(name)); } catch (_) {}
      writeStatus(name, {
        ...status,
        status: 'queued',
        workerPid: null,
        recovered: true,
        queuedAt: status.queuedAt || new Date().toISOString()
      });
      summary.queued += 1;
    } catch (_) { summary.errors += 1; }
  }
  const started = startQueuedJobs({ recovered: true });
  summary.restarted = started.started;
  summary.errors += started.errors;
  return summary;
}

function scheduleRecovery(jobId, reason='worker_exit') {
  const current=readStatus(jobId); if(!current||current.status==='cancelled'||current.status==='done'||current.status==='failed')return false;
  const policy=retryPolicy(); const retryNo=Math.max(0,Number(current.autoRetryCount||0))+1;
  if(retryNo>Math.max(0,policy.maxAttempts-1)){
    const message=reason==='timeout'?'Vietsub vượt quá thời gian xử lý sau nhiều lần thử.':'Worker Vietsub dừng bất thường sau nhiều lần thử.';
    const refunded=refundTimedOut(current,jobId,message);
    writeStatus(jobId,{...current,status:'failed',workerPid:null,error:message,refunded:!!refunded.ok,autoRetryCount:retryNo,completedAt:new Date().toISOString(),timeoutAt:null,nextAttemptAt:null});
    return false;
  }
  const delay=governor.retryDelayMs(retryNo,policy), nextAttemptAt=new Date(Date.now()+delay).toISOString();
  writeStatus(jobId,{...current,status:'queued',workerPid:null,error:null,autoRetryCount:retryNo,lastRecoveryReason:reason,nextAttemptAt,timeoutAt:null,recovered:true,queuedAt:current.queuedAt||new Date().toISOString()});
  return true;
}
function monitorWorkers(){
  const nowMs=Date.now();
  for(const id of listStateJobIds()){
    const st=readStatus(id); if(!st||!['running','processing','queued'].includes(st.status))continue;
    const alive=st.workerPid&&isPidAlive(st.workerPid);
    const deadline=st.timeoutAt?new Date(st.timeoutAt).getTime():0;
    if(alive&&deadline>0&&nowMs>=deadline){ try{process.kill(Number(st.workerPid),'SIGTERM')}catch(_){} scheduleRecovery(id,'timeout'); continue; }
    if(['queued','running','processing'].includes(st.status)&&st.workerPid&&!alive&&!st.nextAttemptAt) scheduleRecovery(id,'worker_exit');
  }
  try{startQueuedJobs()}catch(_){}
}
const monitor=setInterval(monitorWorkers,Math.max(1000,Number(process.env.QTB_RESOURCE_POLL_MS||5000))); monitor.unref?.();

module.exports = {
  STATUS_FILE,
  PAYLOAD_FILE,
  LOCK_FILE,
  validJobId,
  jobDir,
  statusPath,
  payloadPath,
  lockPath,
  readStatus,
  readPayload,
  writePayload,
  writeStatus,
  startJob,
  cancelJob,
  recoverPendingJobs,
  startQueuedJobs,
  activeWorkerCount,
  configuredConcurrency,
  effectiveConcurrency,
  perUserConcurrency,
  isPidAlive,
  atomicWriteJson,
  queuePosition,
  queueSummary,
  scheduleRecovery,
  monitorWorkers
};
