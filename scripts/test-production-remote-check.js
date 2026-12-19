'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { run } = require('./production-remote-check');
const version = require('../package.json').version;
const env = { PRODUCTION_URL: 'https://core.example', QTB_MEDIA_WORKER_URL: 'https://worker.example', QTB_MEDIA_WORKER_TOKEN: 'test-secret', QTB_NODE_ROLE: 'core', DATA_DIR: '/isolated-fixture', PRODUCTION_CHECK_SHARED_STORAGE: '1' };
function fixture(overrides = {}) {
  let cleaned = 0;
  const probe = { relativePath: 'probe-test.json', sha256: 'a'.repeat(64), size: 7 };
  const data = { '/healthz': { ok: true }, '/readyz': { ok: true, ready: true, role: 'core', version }, '/api/build-info': { success: true, app: 'QTB.AI', version }, '/internal/media-worker/v1/health': { success: true, ok: true, role: 'worker' }, '/internal/media-worker/v1/storage-probe': { success: true, ok: true, match: true, sha256: probe.sha256, size: 7 }, ...overrides };
  const fetcher = async (url, options) => { assert.equal(options.redirect, 'error'); return { ok: true, status: 200, json: async () => { const d = data[new URL(url).pathname]; if (d instanceof Error) throw d; return d; } }; };
  return { fetcher, factory: () => ({ createProbe: () => probe, cleanupProbe: () => { cleaned++; return true; } }), get cleaned() { return cleaned; } };
}
test('missing config cannot pass and does not send requests', async () => { const r = await run({}, () => { throw Error('unexpected'); }); assert.equal(r.status, 'BLOCKED'); });
test('valid Core, Worker and checksum pass scoped checks and clean probe', async () => { const f = fixture(); const r = await run(env, f.fetcher, f.factory); assert.equal(r.status, 'PASS'); assert.equal(f.cleaned, 1); assert.ok(!JSON.stringify(r).includes(env.QTB_MEDIA_WORKER_TOKEN)); });
for (const [name, route, value] of [ ['HTML response', '/healthz', new Error('not JSON')], ['not ready', '/readyz', { ok: true, ready: false }], ['wrong release', '/api/build-info', { success: true, app: 'QTB.AI', version: 'old' }], ['wrong worker role', '/internal/media-worker/v1/health', { ok: true, success: true, role: 'core' }], ['checksum mismatch', '/internal/media-worker/v1/storage-probe', { ok: true, success: true, match: true, sha256: 'wrong', size: 7 }] ]) {
  test(name + ' fails', async () => { const f = fixture({ [route]: value }); assert.equal((await run(env, f.fetcher, f.factory)).status, 'FAIL'); if (route.includes('storage-probe')) assert.equal(f.cleaned, 1); });
}
test('HTTP errors cannot pass even with valid JSON', async () => { const f = fixture(); const fetcher = async (...args) => ({ ...await f.fetcher(...args), ok: false, status: 503 }); assert.equal((await run(env, fetcher, f.factory)).status, 'FAIL'); });
test('network errors redact secret text', async () => { const r = await run(env, async () => { throw Error(env.QTB_MEDIA_WORKER_TOKEN); }); assert.equal(r.status, 'FAIL'); assert.ok(!JSON.stringify(r).includes(env.QTB_MEDIA_WORKER_TOKEN)); });
test('storage opt-in required', async () => { const f = fixture(); const r = await run({ ...env, PRODUCTION_CHECK_SHARED_STORAGE: '0' }, f.fetcher, f.factory); assert.equal(r.status, 'BLOCKED'); assert.equal(f.cleaned, 0); });
