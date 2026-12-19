/**
 * recover-stale-jobs.js — hoàn coin an toàn sau restart/crash.
 * Download/AI job cũ được hoàn coin sau restart. Vietsub có worker nền riêng và tự khôi phục.
 */
const { readDB, writeDB } = require('../data/db');
const coinLedger = require('./coin-ledger');
function finishFailed(rec, message) {
  rec.status = 'failed'; rec.error = rec.error || message;
  rec.completedAt = rec.completedAt || new Date().toISOString();
  rec.recoveredAfterRestart = true;
}
function recoverStaleJobs() {
  const db = readDB();
  const summary = { downloads: 0, vietsubs: 0, aiJobs: 0, refundedCoins: 0, changed: false };
  const reason = 'Server đã khởi động lại khi tác vụ đang xử lý. Coin đã được hoàn tự động; vui lòng chạy lại.';
  const recoverList = (list, feature, counterKey, title) => {
    for (const rec of (list || [])) {
      if (!rec || !['running', 'processing'].includes(rec.status)) continue;
      const amount = Number(rec.coinCost || rec.chargedCoins || 0);
      const result = coinLedger.refundCoin(db, { userId: rec.userId, amount, feature, type: 'refund', sourceId: rec.id, title, note: reason, meta: { recoveredAfterRestart: true } });
      if (result.ok) { rec.refunded = amount > 0; if (result.applied) summary.refundedCoins += amount; }
      finishFailed(rec, reason); summary[counterKey] += 1; summary.changed = true;
    }
  };
  recoverList(db.downloads, 'download', 'downloads', 'Hoàn Coin tải video sau restart');
  for (const job of (db.jobs || [])) {
    const unrecoverable = job && job.engine === 'real' && (job.status === 'queued' || (job.status === 'processing' && !job.getUrl && !job.remoteId));
    if (!unrecoverable) continue;
    const amount = Number(job.chargedCoins || 0);
    const result = coinLedger.refundCoin(db, { userId: job.userId, amount, feature: 'ai', type: 'refund', sourceId: job.id, title: 'Hoàn Coin AI job sau restart', note: reason, meta: { recoveredAfterRestart: true } });
    if (result.ok) { job.refunded = amount > 0; if (result.applied) summary.refundedCoins += amount; }
    job.adminNote = reason; finishFailed(job, reason); summary.aiJobs += 1; summary.changed = true;
  }
  if (summary.changed) writeDB(db);
  return summary;
}
module.exports = { recoverStaleJobs };
