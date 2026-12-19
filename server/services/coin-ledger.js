const spendControl = require('./coin-spend-control');
/**
 * coin-ledger.js — sổ cái Coin + giao dịch idempotent.
 *
 * Production:
 * - Mỗi charge/refund được khóa theo user + feature + type + sourceId.
 * - Gọi lại cùng một refund sẽ KHÔNG cộng coin lần hai.
 */
function now() { return new Date().toISOString(); }
function n(v) { const x = Number(v); return Number.isFinite(x) ? x : 0; }
function arr(db) { if (!Array.isArray(db.coinLedger)) db.coinLedger = []; return db.coinLedger; }
function makeId(prefix) { return prefix + '_' + Date.now() + '_' + Math.random().toString(16).slice(2, 8); }
function normalize(v) { return String(v == null ? '' : v); }
function transactionKey(rec) {
  return [rec.userId, rec.feature || 'system', rec.type || '', rec.sourceId || ''].map(normalize).join('|');
}
function findTransaction(db, rec) {
  if (!db || !rec || !rec.userId || !rec.type || !rec.sourceId) return null;
  const key = transactionKey(rec);
  return arr(db).find(row => transactionKey(row) === key) || spendControl.previous(db,rec) || null;
}
function hasTransaction(db, rec) { return !!findTransaction(db, rec); }

function recordCoin(db, rec) {
  if (!db || !rec || !rec.userId) return null;
  const delta = n(rec.delta);
  if (!delta) return null;
  const user = db.users && db.users[rec.userId];
  const row = {
    id: rec.id || makeId('coin'),
    userId: String(rec.userId),
    delta,
    direction: delta > 0 ? 'credit' : 'debit',
    feature: rec.feature || 'system',
    type: rec.type || (delta > 0 ? 'credit' : 'debit'),
    sourceId: rec.sourceId || '',
    title: rec.title || '',
    note: rec.note || '',
    balanceBefore: rec.balanceBefore != null ? n(rec.balanceBefore) : null,
    balanceAfter: rec.balanceAfter != null ? n(rec.balanceAfter) : (user ? n(user.balance) : null),
    createdAt: rec.createdAt || now(),
    meta: rec.meta || undefined,
  };
  arr(db).push(row);
  if (db.coinLedger.length > 10000) db.coinLedger = db.coinLedger.slice(-10000);
  return row;
}

function applyCoin(db, rec) {
  if (!db || !rec || !rec.userId || !rec.type || !rec.sourceId) {
    return { ok: false, applied: false, error: 'Thiếu khóa giao dịch Coin.' };
  }
  const delta = n(rec.delta);
  if (!delta) return { ok: false, applied: false, error: 'Số Coin phải khác 0.' };
  const previous = findTransaction(db, rec);
  if (previous) {
    const user = db.users && db.users[rec.userId];
    // Same idempotency key must also mean the same amount. A conflicting replay is rejected
    // instead of silently returning success with a different debit/refund request.
    if (n(previous.delta) !== delta) return { ok:false, applied:false, duplicate:true, conflict:true, error:'Khóa giao dịch Coin đã được dùng với số Coin khác.', transaction:previous, newBalance:user ? n(user.balance) : previous.balanceAfter };
    return { ok: true, applied: false, duplicate: true, transaction: previous, newBalance: user ? n(user.balance) : previous.balanceAfter };
  }
  const user = db.users && Object.prototype.hasOwnProperty.call(db.users,rec.userId) && db.users[rec.userId];
  if (!user) return { ok: false, applied: false, error: 'Không tìm thấy tài khoản để cập nhật Coin.' };
  if (typeof user.balance !== 'number') user.balance = n(user.balance);
  if (delta < 0 && user.balance + delta < 0) return { ok: false, applied: false, error: 'Không đủ Coin.', newBalance: user.balance };
  if(delta<0&&(rec.type||'charge')==='charge'){const budget=spendControl.canCharge(db,String(rec.userId),-delta);if(!budget.ok)return {...budget,applied:false,newBalance:user.balance};}
  const before = user.balance;
  user.balance += delta;
  const transaction = recordCoin(db, { ...rec, delta, balanceBefore: before, balanceAfter: user.balance });
  spendControl.record(db,transaction);
  return { ok: true, applied: true, duplicate: false, transaction, newBalance: user.balance };
}
function chargeCoin(db, rec) {
  const amount = Math.abs(n(rec && (rec.amount != null ? rec.amount : rec.delta)));
  return applyCoin(db, { ...rec, delta: -amount, type: rec.type || 'charge' });
}
function refundCoin(db, rec) {
  const amount = Math.abs(n(rec && (rec.amount != null ? rec.amount : rec.delta)));
  return applyCoin(db, { ...rec, delta: amount, type: rec.type || 'refund' });
}

function keyOf(x) { return [x.feature || '', x.type || '', x.sourceId || '', x.delta || 0].join('|'); }
function synthTopup(db, userId, seen, out) {
  for (const r of (db.requests || [])) {
    if (r.userId !== userId || r.status !== 'approved') continue;
    const type = r.isAdminAdjust ? 'admin_adjust' : 'topup';
    const base = { userId, delta: n(r.coins), feature: 'coin', type, sourceId: r.id, title: r.isAdminAdjust ? 'Admin điều chỉnh Coin' : 'Nạp Coin', note: r.note || r.transactionRef || '', createdAt: r.approvedAt || r.createdAt, balanceAfter: null, balanceBefore: null, synthetic: true };
    const k = keyOf(base); if (!seen.has(k)) { seen.add(k); out.push(base); }
    if (n(r.referralBonus) > 0) {
      const b = { ...base, delta: n(r.referralBonus), type: 'referral_bonus', title: 'Thưởng giới thiệu khi nạp coin' };
      const kb = keyOf(b); if (!seen.has(kb)) { seen.add(kb); out.push(b); }
    }
  }
}
function synthCharges(db, userId, seen, out) {
  const add = (x) => { const k = keyOf(x); if (!seen.has(k)) { seen.add(k); out.push({ ...x, synthetic: true }); } };
  for (const d of (db.downloads || [])) {
    if (d.userId !== userId || !n(d.coinCost)) continue;
    if (d.status !== 'failed' || d.refunded) add({ userId, delta: -n(d.coinCost), feature: 'download', type: 'charge', sourceId: d.id, title: 'Tải video', note: d.url || '', createdAt: d.createdAt });
    if (d.refunded) add({ userId, delta: n(d.coinCost), feature: 'download', type: 'refund', sourceId: d.id, title: 'Hoàn Coin tải video lỗi', note: d.error || '', createdAt: d.completedAt || d.createdAt });
  }
  for (const v of (db.vietsubs || [])) {
    if (v.userId !== userId || !n(v.coinCost)) continue;
    add({ userId, delta: -n(v.coinCost), feature: 'vietsub', type: 'charge', sourceId: v.id, title: 'Vietsub / xử lý video', note: v.originalName || '', createdAt: v.createdAt });
    if (v.refunded) add({ userId, delta: n(v.coinCost), feature: 'vietsub', type: 'refund', sourceId: v.id, title: 'Hoàn Coin Vietsub lỗi', note: v.error || '', createdAt: v.completedAt || v.createdAt });
  }
  for (const j of (db.jobs || [])) {
    if (j.userId !== userId || !n(j.chargedCoins || 0)) continue;
    add({ userId, delta: -n(j.chargedCoins), feature: 'ai', type: 'charge', sourceId: j.id, title: j.modelTitle || 'AI job', note: j.model || j.provider || '', createdAt: j.createdAt, meta: { projectId: j.projectId || undefined, workspaceId: j.workspaceId || undefined } });
    if (j.refunded) add({ userId, delta: n(j.chargedCoins), feature: 'ai', type: 'refund', sourceId: j.id, title: 'Hoàn Coin AI job', note: j.adminNote || '', createdAt: j.completedAt || j.createdAt, meta: { projectId: j.projectId || undefined, workspaceId: j.workspaceId || undefined } });
  }
  for (const u of (db.usage || [])) {
    if (u.userId !== userId || u.type !== 'tts' || !n(u.coinCost)) continue;
    add({ userId, delta: -n(u.coinCost), feature: 'tts', type: 'charge', sourceId: u.id, title: 'Text to Speech', note: (u.chars || 0) + ' ký tự', createdAt: u.createdAt });
    if (u.refunded) add({ userId, delta: n(u.coinCost), feature: 'tts', type: 'refund', sourceId: u.id, title: 'Hoàn Coin TTS lỗi', note: u.error || '', createdAt: u.completedAt || u.createdAt });
  }
}
function buildUserLedger(db, userId) {
  const rows = []; const seen = new Set();
  for (const r of arr(db).filter(x => x.userId === userId)) { rows.push(r); seen.add(keyOf(r)); }
  synthTopup(db, userId, seen, rows); synthCharges(db, userId, seen, rows);
  return rows.filter(x => x && x.createdAt).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}
function userLedger(db, userId, limit = 80) {
  return buildUserLedger(db, userId).slice(0, Math.max(1, Math.min(Number(limit) || 80, 200)));
}
// Internal reporting may need more than the public API's 200-row cap so monthly totals stay accurate.
function userLedgerAll(db, userId, limit = 10000) {
  return buildUserLedger(db, userId).slice(0, Math.max(1, Math.min(Number(limit) || 10000, 10000)));
}
module.exports = { recordCoin, userLedger, userLedgerAll, findTransaction, hasTransaction, applyCoin, chargeCoin, refundCoin };
