const fs = require('fs');
const crypto = require('crypto');
const storage = require('../storage');
const { readDB, writeDB } = require('../data/db');

const startedAt = Date.now();
const recentRequests = [];
const MAX_REQ = 1200;

function clampText(v, n = 280) { return String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').slice(0, n); }
function iso(v = Date.now()) { return new Date(v).toISOString(); }
function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
function ensureOps(db) {
  if (!Array.isArray(db.errorLog)) db.errorLog = [];
  if (!Array.isArray(db.adminAudit)) db.adminAudit = [];
  return db;
}
function safeWrite(mutator) {
  try {
    const db = ensureOps(readDB());
    mutator(db);
    if (db.errorLog.length > 500) db.errorLog = db.errorLog.slice(-500);
    if (db.adminAudit.length > 500) db.adminAudit = db.adminAudit.slice(-500);
    writeDB(db);
  } catch (_) {}
}

function requestMetrics(req, res, next) {
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
    recentRequests.push({
      at: Date.now(),
      method: req.method,
      path: String(req.path || '').slice(0, 120),
      status: res.statusCode,
      ms: Math.round(elapsed * 10) / 10
    });
    if (recentRequests.length > MAX_REQ) recentRequests.splice(0, recentRequests.length - MAX_REQ);
  });
  next();
}

function recordError(err, req, status = 500) {
  if (Number(status) < 500) return null;
  const row = {
    id: crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'),
    createdAt: iso(),
    resolved: false,
    status: Number(status) || 500,
    requestId: clampText(req && req.requestId, 80),
    method: clampText(req && req.method, 12),
    path: clampText(req && (req.originalUrl || req.path), 220),
    code: clampText(err && err.code, 80),
    name: clampText(err && err.name, 80) || 'Error',
    message: clampText(err && err.message, 500) || 'Server error'
  };
  safeWrite(db => db.errorLog.push(row));
  try { require('./runtime-logger').write('error','http_5xx',{status:row.status,requestId:row.requestId,method:row.method,path:row.path,code:row.code,name:row.name,message:row.message}); } catch (_) {}
  return row;
}

function audit(action, details = {}) {
  const row = {
    id: crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'),
    createdAt: iso(),
    action: clampText(action, 120),
    actor: clampText(details.actor || 'admin', 120),
    role: clampText(details.role || 'admin', 40),
    target: clampText(details.target, 160),
    note: clampText(details.note, 320),
    amount: Number.isFinite(Number(details.amount)) ? Number(details.amount) : null
  };
  safeWrite(db => db.adminAudit.push(row));
  return row;
}

function requestSummary(windowMs = 5 * 60 * 1000) {
  const cutoff = Date.now() - windowMs;
  const rows = recentRequests.filter(r => r.at >= cutoff);
  const apiRows = rows.filter(r => r.path.startsWith('/api') || r.path.startsWith('/auth'));
  const errors = apiRows.filter(r => r.status >= 500);
  const slow = apiRows.filter(r => r.ms >= 1200);
  const latencies = apiRows.map(r => r.ms).sort((a,b)=>a-b);
  const p95 = latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * .95))] : 0;
  return {
    requests: apiRows.length,
    errors5xx: errors.length,
    slowRequests: slow.length,
    avgMs: apiRows.length ? Math.round(apiRows.reduce((s,r)=>s+r.ms,0)/apiRows.length) : 0,
    p95Ms: Math.round(p95 || 0)
  };
}

function diskSummary() {
  try {
    if (typeof fs.statfsSync !== 'function') return null;
    const s = fs.statfsSync(storage.DATA_ROOT || process.cwd());
    const block = Number(s.bsize || 0);
    const total = Number(s.blocks || 0) * block;
    const free = Number(s.bavail || s.bfree || 0) * block;
    return { totalBytes: total, freeBytes: free, usedPct: total ? Math.round((1 - free/total) * 1000)/10 : 0 };
  } catch (_) { return null; }
}

function healthAlerts(snapshot) {
  const h = snapshot || health();
  const alerts = [];
  const rssMb = Number(h.memory?.rssBytes || 0) / 1048576;
  const diskPct = Number(h.storage?.disk?.usedPct || 0);
  if (!h.storage?.dbWritable) alerts.push({severity:'critical',code:'DB_NOT_WRITABLE',message:'Database directory không ghi được.'});
  if (Number(h.requests5m?.errors5xx||0) >= Number(process.env.HEALTH_ALERT_5XX||5)) alerts.push({severity:'high',code:'HTTP_5XX',message:`Có ${h.requests5m.errors5xx} lỗi 5xx trong 5 phút.`});
  if (Number(h.requests5m?.p95Ms||0) >= Number(process.env.HEALTH_ALERT_P95_MS||2500)) alerts.push({severity:'medium',code:'HIGH_LATENCY',message:`P95 đang ${h.requests5m.p95Ms} ms.`});
  if (rssMb >= Number(process.env.HEALTH_ALERT_RSS_MB||1024)) alerts.push({severity:'medium',code:'HIGH_MEMORY',message:`RAM RSS đang ${Math.round(rssMb)} MB.`});
  if (diskPct >= Number(process.env.HEALTH_ALERT_DISK_PCT||90)) alerts.push({severity:'high',code:'LOW_DISK',message:`Ổ dữ liệu đã dùng ${diskPct}%.`});
  if (!h.storage?.persistent && process.env.NODE_ENV === 'production') alerts.push({severity:'high',code:'NO_PERSISTENT_STORAGE',message:'Production chưa dùng persistent DATA_DIR.'});
  return alerts;
}

function health() {
  let dbBytes = 0, dbWritable = true;
  try {
    if (fs.existsSync(storage.DB_FILE)) dbBytes = fs.statSync(storage.DB_FILE).size;
    fs.accessSync(require('path').dirname(storage.DB_FILE), fs.constants.W_OK);
  } catch (_) { dbWritable = false; }
  const mem = process.memoryUsage();
  const req = requestSummary();
  const out = {
    status: dbWritable && req.errors5xx < 5 ? 'healthy' : 'degraded',
    checkedAt: iso(),
    uptimeSeconds: Math.floor(process.uptime()),
    startedAt: iso(startedAt),
    node: process.version,
    memory: { rssBytes: mem.rss, heapUsedBytes: mem.heapUsed, heapTotalBytes: mem.heapTotal },
    storage: { persistent: !!storage.USING_PERSISTENT_DATA_DIR, dbWritable, dbBytes, disk: diskSummary() },
    requests5m: req
  };
  out.alerts = healthAlerts(out);
  if (out.alerts.some(a=>a.severity==='critical'||a.severity==='high')) out.status='degraded';
  return out;
}

function startOfDaysAgo(days) { const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-days); return d.getTime(); }
function after(row, ms) { return new Date(row && (row.createdAt || row.updatedAt || row.completedAt) || 0).getTime() >= ms; }
function analytics(db) {
  ensureOps(db);
  const day = startOfDaysAgo(0), week = startOfDaysAgo(6), month = startOfDaysAgo(29);
  const users = Object.entries(db.users || {}).filter(([id]) => id !== 'guest').map(([,u])=>u || {});
  const jobs = db.jobs || [];
  const ledger = db.coinLedger || [];
  const requests = db.requests || [];
  const jobs7 = jobs.filter(j => after(j, week));
  const done7 = jobs7.filter(j => j.status === 'done').length;
  const failed7 = jobs7.filter(j => j.status === 'failed').length;
  const charged7 = ledger.filter(r => after(r, week) && num(r.delta) < 0).reduce((s,r)=>s+Math.abs(num(r.delta)),0);
  const refunded7 = ledger.filter(r => after(r, week) && String(r.type||'').includes('refund') || false).filter(r=>after(r,week)).reduce((s,r)=>s+Math.max(0,num(r.delta)),0);
  const revenue7 = requests.filter(r => r.status === 'approved' && after(r, week)).reduce((s,r)=>s+num(r.amount),0);
  const revenue30 = requests.filter(r => r.status === 'approved' && after(r, month)).reduce((s,r)=>s+num(r.amount),0);
  const toolMap = {};
  for (const r of ledger.filter(r => after(r, week) && num(r.delta) < 0)) {
    const k = clampText(r.feature || r.type || 'other', 40) || 'other';
    toolMap[k] = (toolMap[k] || 0) + Math.abs(num(r.delta));
  }
  const topTools = Object.entries(toolMap).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([feature,coins])=>({feature,coins:Math.round(coins*100)/100}));
  return {
    users: { total: users.length, activeToday: users.filter(u=>new Date(u.lastActive||0).getTime()>=day).length, active7d: users.filter(u=>new Date(u.lastActive||0).getTime()>=week).length },
    jobs: { total: jobs.length, last7d: jobs7.length, done7d: done7, failed7d: failed7, successRate7d: done7+failed7 ? Math.round(done7/(done7+failed7)*1000)/10 : 0 },
    coin: { charged7d: Math.round(charged7*100)/100, refunded7d: Math.round(refunded7*100)/100, ledgerRows: ledger.length },
    revenue: { last7d: revenue7, last30d: revenue30 },
    topTools,
    errors: { open: db.errorLog.filter(e=>!e.resolved).length, last24h: db.errorLog.filter(e=>after(e, day)).length }
  };
}

function coinAudit(db, limit = 100) {
  ensureOps(db);
  const issues = [];
  const users = db.users || {};
  const rows = db.coinLedger || [];
  const seen = new Map();
  const add = (severity, code, message, extra={}) => issues.push({ severity, code, message, ...extra });
  for (const [id,u] of Object.entries(users)) {
    if (id === 'guest') continue;
    const balance = Number(u && u.balance);
    if (!Number.isFinite(balance)) add('high','INVALID_BALANCE','Số dư không phải số hợp lệ',{userId:id});
    else if (balance < 0) add('high','NEGATIVE_BALANCE','Số dư người dùng đang âm',{userId:id,balance});
  }
  for (const r of rows) {
    const delta = Number(r.delta);
    if (!r.userId || !users[r.userId]) add('medium','ORPHAN_LEDGER','Giao dịch Coin không còn user tương ứng',{sourceId:r.sourceId||r.id,userId:r.userId||''});
    if (!Number.isFinite(delta) || delta === 0) add('medium','INVALID_DELTA','Giao dịch Coin có delta rỗng/không hợp lệ',{sourceId:r.sourceId||r.id,userId:r.userId||''});
    const key = [r.userId,r.type,r.sourceId].map(x=>String(x||'')).join('|');
    if (r.sourceId) {
      seen.set(key,(seen.get(key)||0)+1);
      if (seen.get(key) === 2) add('high','DUPLICATE_SOURCE','Có giao dịch trùng user/type/sourceId',{sourceId:r.sourceId,userId:r.userId||''});
    }
  }
  const balanceTotal = Object.entries(users).filter(([id])=>id!=='guest').reduce((s,[,u])=>s+num(u.balance),0);
  const ledgerNet = rows.reduce((s,r)=>s+num(r.delta),0);
  const recent = rows.slice().filter(Boolean).sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,Math.max(10,Math.min(Number(limit)||100,200)));
  return {
    checkedAt: iso(),
    summary: { users: Object.keys(users).filter(id=>id!=='guest').length, balanceTotal: Math.round(balanceTotal*100)/100, ledgerNet: Math.round(ledgerNet*100)/100, ledgerRows: rows.length, issues: issues.length, high: issues.filter(i=>i.severity==='high').length },
    issues: issues.slice(0,200),
    recent
  };
}

function listErrors(limit=100) {
  const db = ensureOps(readDB());
  return db.errorLog.slice().sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,Math.max(1,Math.min(Number(limit)||100,200)));
}
function resolveError(id) {
  let found = false;
  safeWrite(db => {
    const row = db.errorLog.find(e => e.id === id);
    if (row) { row.resolved = true; row.resolvedAt = iso(); found = true; }
  });
  return found;
}

module.exports = { requestMetrics, recordError, audit, health, healthAlerts, analytics, coinAudit, listErrors, resolveError };
