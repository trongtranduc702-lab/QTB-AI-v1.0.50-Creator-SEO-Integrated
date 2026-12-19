'use strict';
// Synthetic JSON database only. Never load .env or restore over deployed data.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qtb-restore-rehearsal-'));
process.env.DATA_DIR = dir;
process.env.NODE_ENV = 'test';
process.env.DATA_BACKEND = 'json';
try {
  const storage = require('../server/storage');
  assert.ok(path.resolve(storage.DB_FILE).startsWith(path.resolve(dir) + path.sep));
  storage.ensureWritableDirs();
  require('../server/data/db').readDB();
  const dr = require('../server/services/disaster-recovery');
  const original = fs.readFileSync(storage.DB_FILE);
  const snap = dr.create({ reason: 'synthetic-rehearsal' });
  const changed = JSON.parse(original); changed.rehearsalMarker = true;
  fs.writeFileSync(storage.DB_FILE, JSON.stringify(changed));
  assert.throws(() => dr.restore(snap.name), /confirmation/);
  // Snapshot names have millisecond resolution; separate snapshot timestamps.
  const until = Date.now() + 5; while (Date.now() < until) {}
  const result = dr.restore(snap.name, { confirmation: 'RESTORE-DR' });
  assert.deepEqual(fs.readFileSync(storage.DB_FILE), original);
  assert.equal(dr.verify(result.safetySnapshot).ok, true);
  fs.appendFileSync(path.join(dr.ROOT, snap.name, 'database.json'), ' ');
  assert.equal(dr.verify(snap.name).ok, false);
  assert.throws(() => dr.restore(snap.name, { confirmation: 'RESTORE-DR' }), /không hợp lệ/);
  console.log('PASS synthetic restore, safety snapshot, confirmation and corrupt-backup rejection; not a production-copy rehearsal.');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
