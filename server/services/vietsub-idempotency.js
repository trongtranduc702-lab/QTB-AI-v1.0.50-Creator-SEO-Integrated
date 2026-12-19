const crypto = require('crypto');
const fs = require('fs');

const DEFAULT_WINDOW_MS = Math.min(48 * 60 * 60 * 1000, Math.max(5 * 60 * 1000, Number(process.env.QTB_VIETSUB_DEDUPE_WINDOW_MS || 48 * 60 * 60 * 1000)));
const SAMPLE_BYTES = Math.min(1024 * 1024, Math.max(64 * 1024, Number(process.env.QTB_VIETSUB_FINGERPRINT_SAMPLE_BYTES || 512 * 1024)));

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (!value || typeof value !== 'object') return value;
  return Object.keys(value).sort().reduce((out, key) => { out[key] = stable(value[key]); return out; }, {});
}
function sampleFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return 'none';
  const stat = fs.statSync(filePath);
  const size = stat.size;
  const fd = fs.openSync(filePath, 'r');
  try {
    const firstLen = Math.min(SAMPLE_BYTES, size);
    const first = Buffer.alloc(firstLen);
    if (firstLen) fs.readSync(fd, first, 0, firstLen, 0);
    const lastLen = Math.min(SAMPLE_BYTES, Math.max(0, size - firstLen));
    const last = Buffer.alloc(lastLen);
    if (lastLen) fs.readSync(fd, last, 0, lastLen, Math.max(0, size - lastLen));
    return crypto.createHash('sha256').update(String(size)).update(first).update(last).digest('hex');
  } finally { fs.closeSync(fd); }
}
function sanitizedBody(body) {
  const src = body && typeof body === 'object' ? body : {};
  const out = {};
  for (const [key, value] of Object.entries(src)) {
    if (['userId','clientRequestId','idempotencyKey','sourceVideoUrl'].includes(key)) continue;
    out[key] = value;
  }
  return stable(out);
}
function buildFingerprint({ userId, filePath, backgroundPath, body } = {}) {
  const h = crypto.createHash('sha256');
  h.update('qtb-vietsub-request/v2\0');
  h.update(String(userId || '')); h.update('\0');
  h.update(sampleFile(filePath)); h.update('\0');
  h.update(sampleFile(backgroundPath)); h.update('\0');
  h.update(JSON.stringify(sanitizedBody(body)));
  return h.digest('hex');
}
function findReusable(db, userId, fingerprint, windowMs = DEFAULT_WINDOW_MS) {
  if (!db || !fingerprint || !userId) return null;
  const cutoff = Date.now() - Math.min(48 * 60 * 60 * 1000, Math.max(60 * 1000, Number(windowMs) || DEFAULT_WINDOW_MS));
  return (Array.isArray(db.vietsubs) ? db.vietsubs : [])
    .filter((row) => row && row.userId === userId && row.requestFingerprint === fingerprint)
    .filter((row) => ['queued','running','processing','done'].includes(String(row.status || '')))
    .filter((row) => new Date(row.createdAt || 0).getTime() >= cutoff)
    .sort((a,b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))[0] || null;
}
module.exports = { DEFAULT_WINDOW_MS, SAMPLE_BYTES, stable, sampleFile, buildFingerprint, findReusable };
