#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const version = require('../package.json').version;

function origin(value, httpsOnly = false) {
  const u = new URL(value);
  if (!(httpsOnly ? ['https:'] : ['https:', 'http:']).includes(u.protocol) || u.username || u.password || u.search || u.hash || u.pathname !== '/') throw new Error('invalid_origin');
  return u.origin;
}
async function run(env = process.env, fetcher = fetch, probeFactory = () => require('../server/services/shared-storage-probe')) {
  const checks = [];
  const record = (name, status, reason) => checks.push({ name, status, ...(reason ? { reason } : {}) });
  let core, worker;
  try { core = origin(env.PRODUCTION_URL, true); } catch { record('core-config', 'BLOCKED', 'Set PRODUCTION_URL to the HTTPS Core origin.'); }
  try { worker = origin(env.QTB_MEDIA_WORKER_URL); } catch { record('worker-config', 'BLOCKED', 'Set QTB_MEDIA_WORKER_URL to the Worker origin.'); }
  const token = String(env.QTB_MEDIA_WORKER_TOKEN || '').trim();
  if (!token) record('worker-token', 'BLOCKED', 'QTB_MEDIA_WORKER_TOKEN is missing.');
  if (worker?.startsWith('http:') && env.QTB_ALLOW_INSECURE_WORKER_HTTP !== '1') {
    record('worker-transport', 'BLOCKED', 'Use HTTPS; private HTTP requires QTB_ALLOW_INSECURE_WORKER_HTTP=1.');
    worker = null;
  }
  const timeout = Math.max(1000, Math.min(60000, Number(env.PRODUCTION_CHECK_TIMEOUT_MS) || 15000));
  async function check(name, url, predicate, options = {}) {
    try {
      const response = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(timeout) });
      if (!response.ok) { record(name, 'FAIL', `HTTP ${response.status}`); return false; }
      const data = await response.json();
      const ok = predicate(data);
      record(name, ok ? 'PASS' : 'FAIL', ok ? undefined : 'Unexpected JSON status, role or version.');
      return ok;
    } catch { record(name, 'FAIL', 'Request failed, redirected, timed out or returned invalid JSON.'); return false; }
  }
  if (core) {
    await check('core-health', core + '/healthz', d => d?.ok === true && d.draining !== true);
    await check('core-ready', core + '/readyz', d => d?.ok === true && d.ready === true && d.draining !== true && d.role === 'core' && d.version === version);
    await check('core-build', core + '/api/build-info', d => d?.success === true && d.app === 'QTB.AI' && d.version === version);
  }
  let workerHealthy = false;
  if (worker && token) workerHealthy = await check('worker-health', worker + '/internal/media-worker/v1/health', d => d?.success === true && d.ok === true && d.role === 'worker', { headers: { 'x-qtb-worker-token': token } });
  if (env.PRODUCTION_CHECK_SHARED_STORAGE !== '1') record('shared-storage', 'BLOCKED', 'Run on deployed Core with DATA_DIR and PRODUCTION_CHECK_SHARED_STORAGE=1.');
  else if (!workerHealthy || !env.DATA_DIR || env.QTB_NODE_ROLE !== 'core') record('shared-storage', 'BLOCKED', 'Requires healthy Worker, DATA_DIR and QTB_NODE_ROLE=core.');
  else {
    let probe, store;
    try {
      store = probeFactory();
      probe = store.createProbe({ kind: 'production-readiness' });
      await check('shared-storage', worker + '/internal/media-worker/v1/storage-probe', d => d?.success === true && d.ok === true && d.match === true && d.sha256 === probe.sha256 && d.size === probe.size, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-qtb-worker-token': token },
        body: JSON.stringify({ relativePath: probe.relativePath, sha256: probe.sha256 })
      });
    } catch { record('shared-storage', 'FAIL', 'Could not create or verify probe on Core DATA_DIR.'); }
    finally { if (probe && !store.cleanupProbe(probe.relativePath)) record('probe-cleanup', 'FAIL', 'Could not remove the temporary probe.'); }
  }
  const status = checks.some(x => x.status === 'FAIL') ? 'FAIL' : checks.some(x => x.status === 'BLOCKED') ? 'BLOCKED' : 'PASS';
  return { schema: 1, version, checkedAt: new Date().toISOString(), scope: 'Core/Worker readiness and shared-storage visibility only', status, checks,
    remaining: ['Real media render and output download E2E', 'Physical iPhone workflow', 'Live VPS load benchmark', 'Backup/restore rehearsal on isolated copy'] };
}
if (require.main === module) {
  require('../server/services/env-loader').loadEnv();
  run().then(report => {
    const dest = path.resolve(process.env.PRODUCTION_CHECK_REPORT || 'production-check-report.json');
    fs.writeFileSync(dest, JSON.stringify(report, null, 2) + '\n');
    for (const c of report.checks) console.log(c.status, c.name, c.reason || '');
    console.log('Readiness:', report.status, '(not full production certification)');
    process.exitCode = report.status === 'PASS' ? 0 : report.status === 'BLOCKED' ? 2 : 1;
  }).catch(() => { console.error('Could not run or save readiness report.'); process.exitCode = 1; });
}
module.exports = { run, origin };
