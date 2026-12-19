'use strict';

const fs = require('fs');
const path = require('path');
const { readDB, writeDB } = require('../data/db');
const storage = require('../storage');

const TERMINAL = new Set(['done', 'completed', 'failed', 'cancelled', 'canceled', 'success', 'error']);
const COLLECTIONS = [
  { key: 'jobs', kind: 'ai' },
  { key: 'downloads', kind: 'download' },
  { key: 'vietsubs', kind: 'vietsub' },
  { key: 'mediaJobs', kind: 'media' }
];

function nowIso() { return new Date().toISOString(); }
function retentionHours() {
  const n = Number(process.env.QTB_JOB_RETENTION_HOURS || 48);
  // Product policy: completed/failed/cancelled jobs may never remain longer than 48h.
  return Math.max(1, Math.min(48, Number.isFinite(n) ? n : 48));
}
function retentionMs() { return retentionHours() * 60 * 60 * 1000; }
function sweepMs() {
  const n = Number(process.env.QTB_JOB_RETENTION_SWEEP_MS || 10 * 60 * 1000);
  return Math.max(60 * 1000, Math.min(60 * 60 * 1000, Number.isFinite(n) ? n : 10 * 60 * 1000));
}
function terminal(row) { return !!row && TERMINAL.has(String(row.status || '').toLowerCase()); }
function timeMs(value) {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  const n = Date.parse(String(value));
  return Number.isFinite(n) ? n : 0;
}
function terminalAtMs(row) {
  return timeMs(row.completedAt || row.finishedAt || row.cancelledAt || row.updatedAt || row.createdAt) || Date.now();
}
function safeId(value) {
  const s = String(value || '');
  return /^[A-Za-z0-9_-]{3,160}$/.test(s) ? s : '';
}
function under(child, parent) {
  const c = path.resolve(child), p = path.resolve(parent);
  return c === p || c.startsWith(p + path.sep);
}
function rm(target, summary) {
  if (!target) return;
  const allowed = [storage.OUTPUTS_DIR, storage.DOWNLOADS_DIR, storage.PREVIEWS_DIR, storage.PROOFS_DIR, storage.VIETSUB_JOBS_DIR, path.join(storage.DATA_ROOT, 'creator-render-jobs')];
  const full = path.resolve(target);
  if (!allowed.some(root => under(full, root))) return;
  try {
    if (!fs.existsSync(full)) return;
    let bytes = 0;
    try {
      const st = fs.statSync(full);
      if (st.isFile()) bytes = st.size;
    } catch (_) {}
    fs.rmSync(full, { recursive: true, force: true });
    summary.filesRemoved += 1;
    summary.bytesRemoved += bytes;
  } catch (_) { summary.errors += 1; }
}
function localUrlPath(raw) {
  const value = String(raw || '').trim();
  if (!value || /^https?:\/\//i.test(value)) return '';
  const clean = value.split('#')[0].split('?')[0];
  const prefixes = ['/outputs/', '/downloads/', '/previews/', '/proofs/'];
  if (!prefixes.some(p => clean.startsWith(p))) return '';
  try { return storage.resolvePublicUrlPath(clean); } catch (_) { return ''; }
}
function collectLocalPaths(row) {
  const out = new Set();
  const add = value => { const p = localUrlPath(value); if (p) out.add(p); };
  add(row.outputUrl); add(row.url); add(row.responseUrl);
  if (Array.isArray(row.files)) for (const f of row.files) add(f && (f.url || f.outputUrl));
  // AI-uploaded data URIs are persisted as local URLs before a job starts; once the job expires they are no longer needed.
  if (Array.isArray(row.inputImages)) for (const u of row.inputImages) add(u);
  return [...out];
}
function compactArchivedRow(row, archiveAt, purgeAt) {
  const next = { ...row, archived: true, archiveTier: 'temporary-48h', archivedAt: row.archivedAt || archiveAt, purgeAt: row.purgeAt || purgeAt };
  // Live-only fields create needless JSON churn after the job has ended.
  delete next.workerPid; delete next.pid; delete next.queuePosition; delete next.timeoutAt;
  delete next.nextAttemptAt; delete next.resourcePressure; delete next.cancelRequested;
  if (typeof next.log === 'string' && next.log.length > 4000) next.log = next.log.slice(-4000);
  if (Array.isArray(next.logs) && next.logs.length > 30) next.logs = next.logs.slice(-30);
  return next;
}
function cleanupRecord(kind, row, summary) {
  for (const p of collectLocalPaths(row)) rm(p, summary);
  const id = safeId(row.id || row.jobId || row.sourceId);
  if (!id) return;
  if (kind === 'download') rm(path.join(storage.DOWNLOADS_DIR, id), summary);
  if (kind === 'vietsub') {
    rm(path.join(storage.DOWNLOADS_DIR, id), summary);
    rm(path.join(storage.VIETSUB_JOBS_DIR, id), summary);
  }
  if (kind === 'media') {
    const source = safeId(row.sourceId || row.id);
    if (source) {
      rm(path.join(storage.OUTPUTS_DIR, `enhance_${source}`), summary);
      rm(path.join(storage.OUTPUTS_DIR, `background_${source}`), summary);
      rm(path.join(storage.OUTPUTS_DIR, `music_${source}`), summary);
    }
  }
}
function cleanHidden(db, purgedKeys) {
  if (!db.jobHistoryHidden || typeof db.jobHistoryHidden !== 'object') return false;
  let changed = false;
  for (const uid of Object.keys(db.jobHistoryHidden)) {
    const list = Array.isArray(db.jobHistoryHidden[uid]) ? db.jobHistoryHidden[uid] : [];
    const kept = list.filter(x => !purgedKeys.has(String(x && x.key || '')));
    if (kept.length !== list.length) { db.jobHistoryHidden[uid] = kept; changed = true; }
  }
  return changed;
}
function purgeCreatorJobs(summary, now = Date.now(), purgedKeys = new Set()) {
  const root = path.join(storage.DATA_ROOT, 'creator-render-jobs');
  if (!fs.existsSync(root)) return;
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    if (!ent.isDirectory() || !safeId(ent.name)) continue;
    const dir = path.join(root, ent.name), file = path.join(dir, 'status.json');
    let st = null;
    try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { continue; }
    if (!terminal(st)) continue;
    const ended = timeMs(st.finishedAt || st.completedAt || st.updatedAt || st.createdAt) || now;
    if (now - ended < retentionMs()) continue;
    rm(path.join(storage.OUTPUTS_DIR, `video60_job_${ent.name}`), summary);
    rm(dir, summary);
    purgedKeys.add(`creator:${ent.name}`);
    summary.creatorPurged += 1;
  }
}
function plan(now = Date.now()) {
  const db=readDB(); const out={at:new Date(now).toISOString(),retentionHours:retentionHours(),runningProtected:0,terminalWithinRetention:0,eligibleForPurge:0,byCollection:{}};
  for(const spec of COLLECTIONS){let running=0,keep=0,purge=0;for(const row of Array.isArray(db[spec.key])?db[spec.key]:[]){if(!terminal(row)){running++;continue;}const ended=terminalAtMs(row);if(now>=ended+retentionMs())purge++;else keep++;}out.byCollection[spec.key]={runningProtected:running,terminalWithinRetention:keep,eligibleForPurge:purge};out.runningProtected+=running;out.terminalWithinRetention+=keep;out.eligibleForPurge+=purge;}return out;
}
function sweep() {
  const now = Date.now();
  const summary = { at: nowIso(), retentionHours: retentionHours(), archived: 0, purged: 0, creatorPurged: 0, filesRemoved: 0, bytesRemoved: 0, errors: 0 };
  const db = readDB();
  const purgedKeys = new Set();
  let changed = false;

  for (const spec of COLLECTIONS) {
    const rows = Array.isArray(db[spec.key]) ? db[spec.key] : [];
    const kept = [];
    for (const original of rows) {
      if (!terminal(original)) { kept.push(original); continue; }
      const ended = terminalAtMs(original);
      const archiveAt = new Date(ended).toISOString();
      const purgeAtMs = ended + retentionMs();
      const purgeAt = new Date(purgeAtMs).toISOString();
      if (now >= purgeAtMs) {
        cleanupRecord(spec.kind, original, summary);
        const id = safeId(original.id || original.jobId || original.sourceId);
        if (id) purgedKeys.add(`${spec.kind}:${id}`);
        summary.purged += 1;
        changed = true;
        continue;
      }
      const compact = compactArchivedRow(original, archiveAt, purgeAt);
      if (!original.archived || original.purgeAt !== compact.purgeAt || original.workerPid || original.queuePosition || (typeof original.log === 'string' && original.log.length > 4000)) {
        summary.archived += 1;
        changed = true;
      }
      kept.push(compact);
    }
    if (kept.length !== rows.length || changed) db[spec.key] = kept;
  }

  purgeCreatorJobs(summary, now, purgedKeys);
  if (cleanHidden(db, purgedKeys)) changed = true;
  if (changed) writeDB(db);
  return summary;
}
let timer = null;
function start() {
  if (timer) return timer;
  try { sweep(); } catch (_) {}
  timer = setInterval(() => { try { sweep(); } catch (_) {} }, sweepMs());
  timer.unref?.();
  return timer;
}
function stop() { if (timer) clearInterval(timer); timer = null; }

module.exports = { sweep, plan, start, stop, retentionHours, sweepMs };
