'use strict';

const fs = require('fs');
const path = require('path');
const storage = require('../storage');
const coinLedger = require('./coin-ledger');
const planPolicy = require('./plan-policy');
const router860 = require('./creator-ai-router-v860');

const PROJECT_ROOT = path.join(storage.DATA_ROOT, 'creator-projects');
const RENDER_ROOT = path.join(storage.DATA_ROOT, 'creator-render-jobs');

function n(value) {
  const out = Number(value);
  return Number.isFinite(out) ? out : 0;
}
function ts(value) {
  const t = value == null ? 0 : new Date(value).getTime();
  if (Number.isFinite(t) && t > 0) return t;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}
function safeId(value) {
  const id = String(value || '').trim();
  return /^[a-zA-Z0-9_-]{6,100}$/.test(id) ? id : '';
}
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (_) { return null; }
}
function monthKey(value = Date.now()) {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 7) : new Date().toISOString().slice(0, 7);
}
function isRefund(row) {
  return n(row?.delta) > 0 && String(row?.type || '').toLowerCase().includes('refund');
}
function isTopup(row) {
  if (n(row?.delta) <= 0 || isRefund(row)) return false;
  const type = String(row?.type || '').toLowerCase();
  const feature = String(row?.feature || '').toLowerCase();
  return feature === 'coin' || ['topup', 'admin_adjust', 'referral_bonus', 'subscription_bonus', 'trial_bonus'].includes(type);
}
function featureLabel(feature) {
  const key = String(feature || 'system').toLowerCase();
  const labels = {
    ai_router: 'AI B-roll / Smart Router',
    ai: 'AI generation',
    tts: 'Text to Speech',
    vietsub: 'Vietsub',
    download: 'Tải video',
    coin: 'Nạp Credits',
    system: 'Hệ thống',
  };
  return labels[key] || key.replace(/[_-]+/g, ' ');
}
function projectRecord(projectId) {
  const id = safeId(projectId);
  if (!id) return null;
  return readJson(path.join(PROJECT_ROOT, `${id}.json`));
}
function projectName(projectId) {
  return String(projectRecord(projectId)?.name || '').trim().slice(0, 120);
}
function validProjectContext(db, userId, projectId, workspaceId) {
  const pid = safeId(projectId), wid = safeId(workspaceId);
  if (!pid || !wid || !userId) return '';
  const member = db.workspaces?.[wid]?.members?.[userId];
  if (!member) return '';
  const shared = (db.projectShares || []).some((x) => x.workspaceId === wid && x.projectId === pid);
  return shared ? pid : '';
}
function projectIdForLedgerRow(db, row, userId) {
  const owner = String(userId || row?.userId || '').trim();
  const direct = validProjectContext(db, owner, row?.meta?.projectId || row?.projectId, row?.meta?.workspaceId || row?.workspaceId);
  if (direct) return direct;
  const source = String(row?.sourceId || '');
  if (!source) return '';
  const aiRouter = (db.aiRouterJobs || []).find((j) => j.id === source && (!owner || j.userId === owner));
  const routed = validProjectContext(db, owner, aiRouter?.projectId || aiRouter?.meta?.projectId, aiRouter?.workspaceId || aiRouter?.meta?.workspaceId);
  if (routed) return routed;
  const generic = (db.jobs || []).find((j) => j.id === source && (!owner || j.userId === owner));
  return validProjectContext(db, owner, generic?.projectId || generic?.meta?.projectId, generic?.workspaceId || generic?.meta?.workspaceId);
}
function costTotals(rows) {
  let spentCredits = 0, refundedCredits = 0;
  for (const row of rows || []) {
    const delta = n(row?.delta);
    if (delta < 0) spentCredits += Math.abs(delta);
    else if (isRefund(row)) refundedCredits += delta;
  }
  return {
    spentCredits,
    refundedCredits,
    netSpentCredits: Math.max(0, spentCredits - refundedCredits),
  };
}
function projectLedgerRows(db, projectId, ledger) {
  const pid = safeId(projectId);
  if (!pid) return [];
  return (ledger || []).filter((row) => projectIdForLedgerRow(db, row, row?.userId) === pid);
}
function sourceCostMap(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const sourceId = String(row?.sourceId || row?.id || 'unknown');
    let item = map.get(sourceId);
    if (!item) {
      item = { sourceId, spentCredits: 0, refundedCredits: 0, netSpentCredits: 0, transactions: 0, createdAt: row?.createdAt || null, feature: row?.feature || 'system', title: row?.title || featureLabel(row?.feature) };
      map.set(sourceId, item);
    }
    const delta = n(row?.delta);
    if (delta < 0) item.spentCredits += Math.abs(delta);
    else if (isRefund(row)) item.refundedCredits += delta;
    item.netSpentCredits = Math.max(0, item.spentCredits - item.refundedCredits);
    item.transactions += 1;
    if (ts(row?.createdAt) > ts(item.createdAt)) item.createdAt = row?.createdAt || item.createdAt;
  }
  return map;
}
function renderRows(projectId, ledger = [], db = null) {
  const id = safeId(projectId);
  if (!id) return [];
  const sourceMap = sourceCostMap(db ? projectLedgerRows(db, id, ledger) : ledger);
  const out = [];
  try {
    for (const ent of fs.readdirSync(RENDER_ROOT, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const st = readJson(path.join(RENDER_ROOT, ent.name, 'status.json'));
      if (!st || safeId(st.projectId) !== id) continue;
      const sourceCost = sourceMap.get(String(st.id || ent.name)) || { spentCredits: 0, refundedCredits: 0, netSpentCredits: 0 };
      out.push({
        id: st.id || ent.name,
        status: st.status || 'unknown',
        stage: st.stage || null,
        progress: n(st.progress),
        preview: !!st.preview,
        outputUrl: st.outputUrl || st.url || null,
        createdAt: st.createdAt || null,
        updatedAt: st.updatedAt || st.finishedAt || st.startedAt || st.createdAt || null,
        // Final render local is 0 unless a real ledger transaction explicitly uses this render job as sourceId.
        spentCredits: n(sourceCost.spentCredits),
        refundedCredits: n(sourceCost.refundedCredits),
        creditCost: n(sourceCost.netSpentCredits),
        billingSource: n(sourceCost.spentCredits) > 0 ? 'ledger' : 'local',
      });
    }
  } catch (_) {}
  return out.sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt));
}
function costEvents(db, projectId, ledger) {
  const rows = projectLedgerRows(db, projectId, ledger);
  const grouped = sourceCostMap(rows);
  const out = [];
  for (const item of grouped.values()) {
    const routed = (db.aiRouterJobs || []).find((j) => j.id === item.sourceId);
    const generic = (db.jobs || []).find((j) => j.id === item.sourceId);
    const source = routed || generic || null;
    out.push({
      ...item,
      featureLabel: featureLabel(item.feature),
      status: source?.status || null,
      provider: source?.provider || null,
      model: source?.model || source?.estimated?.model || null,
      outputUrl: source?.outputUrl || null,
    });
  }
  return out.sort((a, b) => ts(b.createdAt) - ts(a.createdAt));
}
function projectCostMap(db, userId, ledger) {
  ledger = Array.isArray(ledger) ? ledger : coinLedger.userLedgerAll(db, userId);
  const map = new Map();
  for (const row of ledger) {
    const pid = projectIdForLedgerRow(db, row, userId);
    if (!pid) continue;
    let agg = map.get(pid);
    if (!agg) {
      agg = { projectId: pid, projectName: projectName(pid) || 'Creator Project', spentCredits: 0, refundedCredits: 0, netSpentCredits: 0, transactions: 0, lastActivityAt: null };
      map.set(pid, agg);
    }
    const delta = n(row.delta);
    if (delta < 0) agg.spentCredits += Math.abs(delta);
    if (isRefund(row)) agg.refundedCredits += delta;
    agg.netSpentCredits = Math.max(0, agg.spentCredits - agg.refundedCredits);
    agg.transactions += 1;
    if (ts(row.createdAt) > ts(agg.lastActivityAt)) agg.lastActivityAt = row.createdAt || null;
  }
  return map;
}
function projectCost(db, userId, projectId) {
  const pid = safeId(projectId);
  const ledger = coinLedger.userLedgerAll(db, userId);
  const agg = projectCostMap(db, userId, ledger).get(pid) || {
    projectId: pid,
    projectName: projectName(pid) || 'Creator Project',
    spentCredits: 0,
    refundedCredits: 0,
    netSpentCredits: 0,
    transactions: 0,
    lastActivityAt: null,
  };
  const projectRows = projectLedgerRows(db, pid, ledger);
  const renders = renderRows(pid, ledger, db);
  return {
    ...agg,
    renderCount: renders.length,
    renders: renders.slice(0, 30),
    latestRender: renders[0] || null,
    costEvents: costEvents(db, pid, ledger).slice(0, 40),
    recentTransactions: projectRows.slice(0, 80).map((row) => ({
      id: row.id || null,
      sourceId: row.sourceId || '',
      delta: n(row.delta),
      feature: row.feature || 'system',
      featureLabel: featureLabel(row.feature),
      type: row.type || '',
      title: row.title || featureLabel(row.feature),
      note: row.note || '',
      createdAt: row.createdAt || null,
      balanceAfter: row.balanceAfter == null ? null : n(row.balanceAfter),
    })),
  };
}
function summary(db, userId, opts = {}) {
  const limit = Math.max(1, Math.min(200, Number(opts.limit) || 80));
  const user = db.users?.[userId] || {};
  const ledger = coinLedger.userLedgerAll(db, userId);
  const month = monthKey();
  const monthRows = ledger.filter((row) => monthKey(row.createdAt) === month);
  const spentThisMonth = monthRows.filter((row) => n(row.delta) < 0).reduce((s, row) => s + Math.abs(n(row.delta)), 0);
  const refundedThisMonth = monthRows.filter(isRefund).reduce((s, row) => s + n(row.delta), 0);
  const addedThisMonth = monthRows.filter(isTopup).reduce((s, row) => s + n(row.delta), 0);
  const byFeature = new Map();
  for (const row of monthRows) {
    if (n(row.delta) >= 0) continue;
    const key = String(row.feature || 'system');
    const item = byFeature.get(key) || { feature: key, label: featureLabel(key), credits: 0, refundedCredits: 0, netCredits: 0, transactions: 0 };
    item.credits += Math.abs(n(row.delta));
    item.transactions += 1;
    byFeature.set(key, item);
  }
  for (const row of monthRows.filter(isRefund)) {
    const key = String(row.feature || 'system');
    const item = byFeature.get(key) || { feature: key, label: featureLabel(key), credits: 0, refundedCredits: 0, netCredits: 0, transactions: 0 };
    item.refundedCredits += n(row.delta);
    byFeature.set(key, item);
  }
  for (const item of byFeature.values()) item.netCredits = Math.max(0, item.credits - item.refundedCredits);
  const projects = [...projectCostMap(db, userId, ledger).values()]
    .sort((a, b) => b.netSpentCredits - a.netSpentCredits || ts(b.lastActivityAt) - ts(a.lastActivityAt))
    .slice(0, 12)
    .map((p) => ({ ...p, renderCount: renderRows(p.projectId, ledger, db).length }));
  let budget = null;
  try { budget = router860.budgetSnapshot(db, userId); } catch (_) {}
  const all = costTotals(ledger);
  return {
    version: '8.90.0',
    unit: 'QTB Credits',
    legacyUnit: 'Coin',
    conversion: { creditsPerCoin: 1 },
    walletCredits: n(user.balance),
    month,
    spentThisMonth,
    refundedThisMonth,
    netSpentThisMonth: Math.max(0, spentThisMonth - refundedThisMonth),
    addedThisMonth,
    spentAllTime: all.spentCredits,
    refundedAllTime: all.refundedCredits,
    netSpentAllTime: all.netSpentCredits,
    byFeature: [...byFeature.values()].sort((a, b) => b.netCredits - a.netCredits),
    topProjects: projects,
    recent: ledger.slice(0, limit).map((row) => ({
      id: row.id || null,
      delta: n(row.delta),
      direction: row.direction || (n(row.delta) >= 0 ? 'credit' : 'debit'),
      feature: row.feature || 'system',
      featureLabel: featureLabel(row.feature),
      type: row.type || '',
      sourceId: row.sourceId || '',
      title: row.title || featureLabel(row.feature),
      note: row.note || '',
      createdAt: row.createdAt || null,
      balanceAfter: row.balanceAfter == null ? null : n(row.balanceAfter),
      projectId: projectIdForLedgerRow(db, row, userId) || null,
    })),
    plan: planPolicy.currentPlan(user),
    budget: budget?.budget || null,
    budgetSpentThisMonth: n(budget?.spentThisMonth),
    budgetRemainingMonthly: budget?.remainingMonthly == null ? null : n(budget.remainingMonthly),
  };
}

module.exports = { summary, projectCost, projectCostMap, renderRows, projectIdForLedgerRow };
