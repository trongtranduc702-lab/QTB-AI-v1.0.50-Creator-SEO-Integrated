'use strict';

const fs = require('fs');
const path = require('path');
const storage = require('../storage');
const { readDB } = require('../data/db');
const workspace = require('./workspace-platform');
const credits890 = require('./credits-insights-v890');

const PROJECT_ROOT = path.join(storage.DATA_ROOT, 'creator-projects');
const RENDER_ROOT = path.join(storage.DATA_ROOT, 'creator-render-jobs');

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (_) { return null; }
}

function safeProjectId(value) {
  const id = String(value || '').trim();
  return /^[a-zA-Z0-9_-]{6,100}$/.test(id) ? id : '';
}

function latestJobsByProject() {
  const map = new Map();
  try {
    for (const ent of fs.readdirSync(RENDER_ROOT, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const st = readJson(path.join(RENDER_ROOT, ent.name, 'status.json'));
      if (!st?.projectId) continue;
      const projectId = safeProjectId(st.projectId);
      if (!projectId) continue;
      const updatedAt = Number(st.updatedAt || st.finishedAt || st.startedAt || st.createdAt || 0);
      const prev = map.get(projectId);
      if (!prev || updatedAt > prev._sortAt) map.set(projectId, { ...st, _sortAt: updatedAt });
    }
  } catch (_) {}
  return map;
}

function normalizeStatus(job) {
  const raw = String(job?.status || '').toLowerCase();
  if (raw === 'queued') return 'queued';
  if (raw === 'running') return 'running';
  if (raw === 'completed') return 'ready';
  if (raw === 'failed') return 'failed';
  return 'draft';
}

function list(userId, workspaceId, limit = 120) {
  const db = workspace.ensure(readDB());
  workspace.assertRole(db, workspaceId, userId, 'viewer');
  const jobs = latestJobsByProject();
  const costMap = credits890.projectCostMap(db, userId);
  const max = Math.max(1, Math.min(250, Number(limit) || 120));
  const shares = (db.projectShares || []).filter((x) => x.workspaceId === workspaceId);
  const rows = shares.map((share) => {
    const projectId = safeProjectId(share.projectId);
    const record = projectId ? readJson(path.join(PROJECT_ROOT, `${projectId}.json`)) : null;
    const data = record?.snapshot?.data || {};
    const job = jobs.get(projectId) || null;
    const status = record ? normalizeStatus(job) : 'missing';
    const updatedAt = Math.max(Number(record?.updatedAt || record?.snapshot?.at || 0), Number(job?._sortAt || 0));
    const credit = costMap.get(projectId) || {spentCredits:0,refundedCredits:0,transactions:0,lastActivityAt:null};
    return {
      projectId,
      name: String(record?.name || 'Project không còn tồn tại').slice(0, 120),
      revision: Number(record?.revision || 0),
      updatedAt,
      sceneCount: Array.isArray(data.plan?.scenes) ? data.plan.scenes.length : 0,
      ratio: String(data.ratio || '9:16').slice(0, 16),
      templateId: data.plan?.templateId || null,
      article: String(data.article || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      permission: share.permission || 'editor',
      sharedAt: share.createdAt || null,
      personalCredits: {spent: Number(credit.spentCredits || 0), refunded: Number(credit.refundedCredits || 0), net: Number(credit.netSpentCredits || Math.max(0, Number(credit.spentCredits || 0) - Number(credit.refundedCredits || 0))), transactions: Number(credit.transactions || 0), lastActivityAt: credit.lastActivityAt || null},
      status,
      progress: Math.max(0, Math.min(100, Number(job?.progress || (status === 'ready' ? 100 : 0)) || 0)),
      latestJob: job ? {
        id: job.id || null,
        status: job.status || null,
        stage: job.stage || null,
        progress: Number(job.progress || 0),
        outputUrl: job.outputUrl || job.url || null,
        error: job.error || null,
        updatedAt: job.updatedAt || job.finishedAt || job.createdAt || null,
        qualityGate: job.qualityGate || null,
      } : null,
    };
  }).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, max);

  const metrics = {
    total: rows.length,
    draft: rows.filter((x) => x.status === 'draft').length,
    active: rows.filter((x) => ['queued', 'running'].includes(x.status)).length,
    ready: rows.filter((x) => x.status === 'ready').length,
    failed: rows.filter((x) => x.status === 'failed').length,
  };
  return { projects: rows, metrics };
}

module.exports = { list };
