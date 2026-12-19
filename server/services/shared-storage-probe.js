'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const storage = require('../storage');

const PROBE_DIR_NAME = '.qtb-probes';
const MAX_PROBE_BYTES = 64 * 1024;

function probeRoot() {
  return path.join(storage.DATA_ROOT, PROBE_DIR_NAME);
}

function normalizeRelativePath(value) {
  const input = String(value || '').trim().replace(/\\/g, '/');
  if (!input || input.includes('..') || input.startsWith('/') || !/^probe-[a-zA-Z0-9._-]+\.json$/.test(input)) {
    throw new Error('Shared-storage probe path không hợp lệ.');
  }
  return input;
}

function resolveProbePath(relativePath) {
  const rel = normalizeRelativePath(relativePath);
  const root = path.resolve(probeRoot());
  const full = path.resolve(root, rel);
  if (!full.startsWith(root + path.sep)) throw new Error('Shared-storage probe path vượt thư mục cho phép.');
  return { rel, full, root };
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function createProbe(extra = {}) {
  fs.mkdirSync(probeRoot(), { recursive: true });
  const relativePath = `probe-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.json`;
  const { full } = resolveProbePath(relativePath);
  const payload = Buffer.from(JSON.stringify({
    qtb: 'shared-storage-probe',
    createdAt: new Date().toISOString(),
    nonce: crypto.randomBytes(12).toString('hex'),
    ...extra
  }));
  fs.writeFileSync(full, payload);
  return { relativePath, fullPath: full, sha256: sha256(payload), size: payload.length };
}

function verifyProbe(relativePath, expectedSha256) {
  const { rel, full } = resolveProbePath(relativePath);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return { ok:false, relativePath:rel, error:'probe_not_visible' };
  const stat = fs.statSync(full);
  if (stat.size <= 0 || stat.size > MAX_PROBE_BYTES) return { ok:false, relativePath:rel, error:'probe_size_invalid', size:stat.size };
  const data = fs.readFileSync(full);
  const actual = sha256(data);
  const expected = String(expectedSha256 || '').trim().toLowerCase();
  const match = /^[a-f0-9]{64}$/.test(expected) && actual === expected;
  return { ok:match, relativePath:rel, size:data.length, sha256:actual, match, error:match ? null : 'probe_hash_mismatch' };
}

function cleanupProbe(relativePath) {
  try {
    const { full } = resolveProbePath(relativePath);
    fs.unlinkSync(full);
    return true;
  } catch (_) { return false; }
}

module.exports = { PROBE_DIR_NAME, MAX_PROBE_BYTES, probeRoot, createProbe, verifyProbe, cleanupProbe, _test:{ normalizeRelativePath, resolveProbePath, sha256 } };
