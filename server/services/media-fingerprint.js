'use strict';

const fs = require('fs');
const crypto = require('crypto');

const SAMPLE_BYTES = Math.max(64 * 1024, Math.min(1024 * 1024, Number(process.env.QTB_DEDUPE_SAMPLE_BYTES || 256 * 1024)));

function stable(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(stable);
  if (typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = stable(value[key]);
    return out;
  }
  return value;
}

function sampleFile(filePath) {
  const stat = fs.statSync(filePath);
  const size = Number(stat.size || 0);
  const hash = crypto.createHash('sha256');
  hash.update(String(size));
  const fd = fs.openSync(filePath, 'r');
  try {
    const firstLen = Math.min(SAMPLE_BYTES, size);
    if (firstLen > 0) {
      const first = Buffer.alloc(firstLen);
      fs.readSync(fd, first, 0, firstLen, 0);
      hash.update(first);
    }
    if (size > SAMPLE_BYTES) {
      const lastLen = Math.min(SAMPLE_BYTES, size);
      const last = Buffer.alloc(lastLen);
      fs.readSync(fd, last, 0, lastLen, Math.max(0, size - lastLen));
      hash.update(last);
    }
  } finally { fs.closeSync(fd); }
  return hash.digest('hex');
}

function fingerprint(kind, files = [], settings = {}) {
  const hash = crypto.createHash('sha256');
  hash.update(String(kind || 'media'));
  for (const file of files.filter(Boolean)) {
    hash.update('|');
    hash.update(sampleFile(file));
  }
  hash.update('|');
  hash.update(JSON.stringify(stable(settings || {})));
  return `${String(kind || 'media')}:${hash.digest('hex')}`;
}

module.exports = { fingerprint, sampleFile, stable };
