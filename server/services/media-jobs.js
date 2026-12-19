const crypto = require('crypto');
const { readDB, writeDB } = require('../data/db');

const KINDS = new Set(['music', 'enhance', 'background']);
const STATUSES = new Set(['queued', 'running', 'processing', 'done', 'failed', 'cancelled']);

function now() { return new Date().toISOString(); }
function clean(value, max = 160) { return String(value == null ? '' : value).replace(/[\r\n\t]/g, ' ').trim().slice(0, max); }
function id(kind) { return `media_${kind}_${crypto.randomBytes(8).toString('hex')}`; }
function ensure(db) { if (!Array.isArray(db.mediaJobs)) db.mediaJobs = []; return db; }
function safeKind(value) { return KINDS.has(String(value)) ? String(value) : 'music'; }
function safeStatus(value, fallback = 'queued') { return STATUSES.has(String(value)) ? String(value) : fallback; }

function publicJob(job) {
  if (!job) return null;
  return {
    id: job.id,
    sourceId: job.sourceId || null,
    kind: job.kind,
    mediaKind: job.kind,
    title: job.title || 'Tác vụ media',
    status: job.status,
    progress: Number.isFinite(Number(job.progress)) ? Math.max(0, Math.min(100, Number(job.progress))) : 0,
    outputUrl: job.outputUrl || null,
    error: job.error || null,
    settings: job.settings || {},
    createdAt: job.createdAt || null,
    startedAt: job.startedAt || null,
    completedAt: job.completedAt || null,
    updatedAt: job.updatedAt || null,
    retryCount: Number(job.retryCount || 0),
    cancelledAt: job.cancelledAt || null,
    queuePosition: Number.isFinite(Number(job.queuePosition)) ? Math.max(1, Math.floor(Number(job.queuePosition))) : null,
    priority: ['high','normal','low'].includes(String(job.priority)) ? String(job.priority) : 'normal',
    queuedAt: job.queuedAt || job.createdAt || null,
    timeoutAt: job.timeoutAt || null,
    resourcePressure: job.resourcePressure || null,
    nextAttemptAt: job.nextAttemptAt || null,
    archived: !!job.archived,
    archiveTier: job.archiveTier || null,
    archivedAt: job.archivedAt || null,
    purgeAt: job.purgeAt || null
  };
}

function create({ ownerId, sourceId, kind, title, status = 'queued', progress = 0, settings = {}, priority = 'normal' } = {}) {
  const db = ensure(readDB());
  const t = now();
  const job = {
    id: id(safeKind(kind)),
    sourceId: clean(sourceId, 120) || null,
    ownerId: clean(ownerId, 120) || null,
    kind: safeKind(kind),
    title: clean(title, 180) || 'Tác vụ media',
    status: safeStatus(status),
    progress: Math.max(0, Math.min(100, Number(progress) || 0)),
    outputUrl: null,
    error: null,
    settings: settings && typeof settings === 'object' ? settings : {},
    createdAt: t,
    startedAt: ['running', 'processing'].includes(status) ? t : null,
    completedAt: null,
    updatedAt: t,
    queuePosition: null,
    priority: ['high','normal','low'].includes(String(priority)) ? String(priority) : 'normal',
    queuedAt: t
  };
  db.mediaJobs.unshift(job);
  if (db.mediaJobs.length > 1000) db.mediaJobs.length = 1000;
  writeDB(db);
  return publicJob(job);
}

function update(sourceId, patch = {}) {
  const key = clean(sourceId, 120);
  if (!key) return null;
  const db = ensure(readDB());
  const job = db.mediaJobs.find(row => row.sourceId === key || row.id === key);
  if (!job) return null;
  if (patch.status != null) job.status = safeStatus(patch.status, job.status);
  if (patch.progress != null && Number.isFinite(Number(patch.progress))) job.progress = Math.max(0, Math.min(100, Number(patch.progress)));
  if (patch.outputUrl !== undefined) job.outputUrl = patch.outputUrl ? clean(patch.outputUrl, 500) : null;
  if (patch.error !== undefined) job.error = patch.error ? clean(patch.error, 1200) : null;
  if (patch.title !== undefined) job.title = clean(patch.title, 180) || job.title;
  if (patch.settings && typeof patch.settings === 'object') job.settings = patch.settings;
  if (patch.retryCount != null && Number.isFinite(Number(patch.retryCount))) job.retryCount = Math.max(0, Math.floor(Number(patch.retryCount)));
  if (patch.cancelledAt !== undefined) job.cancelledAt = patch.cancelledAt || null;
  if (patch.queuePosition !== undefined) job.queuePosition = patch.queuePosition == null ? null : Math.max(1, Math.floor(Number(patch.queuePosition) || 1));
  if (patch.priority !== undefined) job.priority = ['high','normal','low'].includes(String(patch.priority)) ? String(patch.priority) : (job.priority || 'normal');
  if (patch.queuedAt !== undefined) job.queuedAt = patch.queuedAt || job.queuedAt || job.createdAt || now();
  if (patch.timeoutAt !== undefined) job.timeoutAt = patch.timeoutAt || null;
  if (patch.resourcePressure !== undefined) job.resourcePressure = clean(patch.resourcePressure, 40) || null;
  if (patch.nextAttemptAt !== undefined) job.nextAttemptAt = patch.nextAttemptAt || null;
  if (['running', 'processing'].includes(job.status) && !job.startedAt) job.startedAt = now();
  if (job.status === 'cancelled') job.cancelledAt = job.cancelledAt || now();
  if (['done', 'failed', 'cancelled'].includes(job.status)) { job.progress = job.status === 'done' ? 100 : job.progress; job.completedAt = job.completedAt || now(); }
  job.updatedAt = now();
  writeDB(db);
  return publicJob(job);
}

function list(ownerId, limit = 100) {
  const uid = clean(ownerId, 120);
  if (!uid) return [];
  const db = ensure(readDB());
  return db.mediaJobs.filter(row => row.ownerId === uid).slice(0, Math.max(1, Math.min(300, Number(limit) || 100))).map(publicJob);
}

function getForOwner(jobId, ownerId) {
  const key = clean(jobId, 120), uid = clean(ownerId, 120);
  if (!key || !uid) return null;
  const db = ensure(readDB());
  return publicJob(db.mediaJobs.find(row => (row.id === key || row.sourceId === key) && row.ownerId === uid));
}

module.exports = { create, update, list, getForOwner, publicJob };
