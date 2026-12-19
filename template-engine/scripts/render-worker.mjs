import { spawn } from 'node:child_process';
import os from 'node:os';
import { openRenderDb, event } from './render-db.mjs';
import { safeId, sleep } from './lib/infra-common.mjs';

const workerId = process.env.QTB_WORKER_ID || `${os.hostname()}-${process.pid}`;
const baseConcurrency = Math.max(1, Math.min(8, Number(process.env.QTB_RENDER_WORKER_CONCURRENCY ?? process.env.QTB_CREATOR_RENDER_CONCURRENCY ?? 1)));
const staleMs = Math.max(15000, Number(process.env.QTB_RENDER_STALE_MS ?? 120000));
const timeoutMs = Math.max(60_000, Number(process.env.QTB_CREATOR_TIMEOUT_MINUTES ?? 120) * 60_000);
const { db, file } = openRenderDb();

function resourceSnapshot() {
  const cpus = Math.max(1, (os.cpus() || []).length || 1);
  const load = Number(os.loadavg?.()[0] || 0) / cpus;
  const total = Math.max(1, Number(os.totalmem() || 1));
  const used = 1 - Math.max(0, Number(os.freemem() || 0)) / total;
  const highMem = Number(process.env.QTB_RESOURCE_HIGH_MEMORY_RATIO ?? 0.86);
  const criticalMem = Number(process.env.QTB_RESOURCE_CRITICAL_MEMORY_RATIO ?? 0.93);
  const highCpu = Number(process.env.QTB_RESOURCE_HIGH_CPU_RATIO ?? 0.9);
  const criticalCpu = Number(process.env.QTB_RESOURCE_CRITICAL_CPU_RATIO ?? 1.15);
  let pressure = 'normal';
  if (used >= criticalMem || load >= criticalCpu) pressure = 'critical';
  else if (used >= highMem || load >= highCpu) pressure = 'high';
  return { pressure, cpuLoadRatio: load, memoryUsedRatio: used };
}
function effectiveConcurrency() {
  const state = resourceSnapshot();
  if (state.pressure === 'critical') return Math.max(1, Math.floor(baseConcurrency * Number(process.env.QTB_RESOURCE_CRITICAL_CONCURRENCY_FACTOR ?? 0.25)));
  if (state.pressure === 'high') return Math.max(1, Math.floor(baseConcurrency * Number(process.env.QTB_RESOURCE_HIGH_CONCURRENCY_FACTOR ?? 0.5)));
  return baseConcurrency;
}
function heartbeat() {
  db.prepare('INSERT INTO worker_heartbeats(worker_id,pid,updated_at) VALUES(?,?,?) ON CONFLICT(worker_id) DO UPDATE SET pid=excluded.pid,updated_at=excluded.updated_at').run(workerId, process.pid, Date.now());
}
function recoverStale() {
  const cutoff = Date.now() - staleMs;
  const rows = db.prepare("SELECT j.id FROM render_jobs j LEFT JOIN worker_heartbeats h ON h.worker_id=j.worker_id WHERE j.status='running' AND (j.worker_id IS NULL OR h.updated_at IS NULL OR h.updated_at < ?)").all(cutoff);
  for (const r of rows) {
    db.prepare("UPDATE render_jobs SET status='queued',worker_id=NULL,started_at=NULL,next_attempt_at=? WHERE id=?").run(Date.now() + 1000, r.id);
    event(db, { jobId:r.id, workerId, event:'stale-recovered' });
  }
}
function claim() {
  const now = Date.now();
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare("SELECT * FROM render_jobs WHERE status='queued' AND next_attempt_at<=? ORDER BY created_at LIMIT 1").get(now);
    if (!row) { db.exec('COMMIT'); return null; }
    db.prepare("UPDATE render_jobs SET status='running',attempts=attempts+1,started_at=?,worker_id=?,error=NULL WHERE id=? AND status='queued'").run(now, workerId, row.id);
    db.exec('COMMIT');
    return db.prepare('SELECT * FROM render_jobs WHERE id=?').get(row.id);
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
function run(job) {
  return new Promise((resolve) => {
    if (!safeId(job.id) || !safeId(job.composition_id) || !job.output_path || String(job.output_path).startsWith('-')) return resolve({ ok:false, error:'invalid job' });
    const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const args = ['remotion','render','src/Root.tsx',job.composition_id,job.output_path,'--codec',job.codec || 'h264'];
    if (job.input_props_path) args.push('--props', job.input_props_path);
    const child = spawn(cmd, args, { stdio:'inherit', shell:false });
    let settled = false;
    const finish = (result) => { if (settled) return; settled = true; clearTimeout(timer); resolve(result); };
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch {}
      setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 5000).unref?.();
      finish({ ok:false, error:`render timeout after ${Math.round(timeoutMs/60000)}m` });
    }, timeoutMs);
    timer.unref?.();
    child.once('error', (e) => finish({ ok:false, error:e.message }));
    child.once('exit', (code) => finish({ ok:code === 0, error:code === 0 ? null : `exit ${code}` }));
  });
}
async function execute(job) {
  event(db, { jobId:job.id, workerId, event:'started', detail:`pressure=${resourceSnapshot().pressure}` });
  const res = await run(job);
  const now = Date.now();
  if (res.ok) {
    db.prepare("UPDATE render_jobs SET status='completed',finished_at=?,error=NULL WHERE id=?").run(now, job.id);
    event(db, { jobId:job.id, workerId, event:'completed' });
    return;
  }
  if (job.attempts < job.max_attempts) {
    const backoff = Math.min(60000, 1000 * 2 ** Math.max(0, job.attempts - 1));
    db.prepare("UPDATE render_jobs SET status='queued',next_attempt_at=?,error=?,worker_id=NULL WHERE id=?").run(now + backoff, res.error, job.id);
    event(db, { jobId:job.id, workerId, event:'retry', detail:res.error });
  } else {
    db.prepare("UPDATE render_jobs SET status='failed',finished_at=?,error=? WHERE id=?").run(now, res.error, job.id);
    event(db, { jobId:job.id, workerId, event:'failed', detail:res.error });
  }
}

console.log(`QTB render worker DB=${file} id=${workerId} baseConcurrency=${baseConcurrency}`);
const active = new Set();
while (true) {
  heartbeat();
  recoverStale();
  const limit = effectiveConcurrency();
  while (active.size < limit) {
    const job = claim();
    if (!job) break;
    const task = execute(job).finally(() => active.delete(task));
    active.add(task);
  }
  await sleep(active.size ? 250 : 1000);
}
