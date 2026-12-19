#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const pkg = require('../package.json');
const target = String(process.env.BENCHMARK_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const endpoint = String(process.env.BENCHMARK_PATH || '/healthz');
const allowRemote = /^(1|true|yes)$/i.test(String(process.env.BENCHMARK_ALLOW_REMOTE || ''));
const skipFunctional = /^(1|true|yes)$/i.test(String(process.env.BENCHMARK_SKIP_FUNCTIONAL || ''));
const noAutostart = /^(0|false|no)$/i.test(String(process.env.BENCHMARK_AUTOSTART || '1'));
const reportDir = path.resolve(ROOT, String(process.env.BENCHMARK_REPORT_DIR || 'benchmark-reports'));
const maxConcurrency = Math.max(1, Math.min(250, Number(process.env.BENCHMARK_MAX_CONCURRENCY || 100) || 100));

function isLoopback(url) {
  try { return ['localhost', '127.0.0.1', '::1'].includes(new URL(url).hostname); }
  catch (_) { return false; }
}
if (!isLoopback(target) && !allowRemote) {
  console.error('❌ Benchmark remote bị chặn. Nếu đây là VPS/domain của bạn, đặt BENCHMARK_ALLOW_REMOTE=1.');
  process.exit(2);
}

function parseTiers() {
  const raw = String(process.env.BENCHMARK_TIERS || '20,50,100');
  const out = [...new Set(raw.split(',').map(x => Number(x.trim())).filter(Number.isFinite).map(x => Math.max(1, Math.min(maxConcurrency, Math.floor(x)))))];
  return out.length ? out : [20, 50, 100].filter(x => x <= maxConcurrency);
}
function parseSeconds(tiers) {
  const raw = String(process.env.BENCHMARK_SECONDS || '8,8,10').split(',').map(x => Number(x.trim())).filter(Number.isFinite);
  return tiers.map((_, i) => Math.max(1, Math.min(120, Math.floor(raw[i] || raw[raw.length - 1] || 8))));
}
function percentile(sorted, p) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] || 0;
}
function systemSnapshot() {
  const total = os.totalmem();
  const free = os.freemem();
  return {
    at: new Date().toISOString(),
    cpuCount: os.cpus().length,
    loadAvg1m: Number((os.loadavg()[0] || 0).toFixed(2)),
    totalRamMb: Math.round(total / 1024 / 1024),
    freeRamMb: Math.round(free / 1024 / 1024),
    usedRamPct: Number((((total - free) / Math.max(1, total)) * 100).toFixed(1))
  };
}
async function requestOnce(url) {
  const started = process.hrtime.bigint();
  try {
    const r = await fetch(url, { headers: { 'user-agent': `QTB-AI-benchmark/${pkg.version}` }, signal: AbortSignal.timeout(15_000) });
    await r.arrayBuffer();
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    return { ok: r.ok, status: r.status, ms };
  } catch (e) {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    return { ok: false, status: 0, ms, error: String(e && e.message || e) };
  }
}
async function healthReady(url) {
  try { const r = await requestOnce(url); return r.ok; } catch (_) { return false; }
}
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function waitReady(url, timeoutMs = 30_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await healthReady(url)) return true;
    await sleep(300);
  }
  return false;
}

let localChild = null;
let tempDataDir = null;
async function ensureTarget() {
  const healthUrl = target + endpoint;
  if (await healthReady(healthUrl)) return { autostarted: false };
  if (!isLoopback(target) || noAutostart) throw new Error(`Không kết nối được ${healthUrl}. Hãy chạy web trước rồi thử lại.`);
  const u = new URL(target);
  const port = Number(u.port || 80);
  tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qtb-benchmark-'));
  const env = {
    ...process.env,
    PORT: String(port),
    DATA_DIR: tempDataDir,
    NODE_ENV: 'development',
    QTB_NODE_ROLE: 'all',
    QTB_EXTERNAL_WORKER: '1',
    QTB_RELEASE: 'benchmark',
    API_RATE_LIMIT_PER_MINUTE: '1000000',
    HEAVY_RATE_LIMIT_PER_MINUTE: '1000000'
  };
  localChild = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  localChild.stderr.on('data', d => { stderr += String(d).slice(-4000); });
  const ready = await waitReady(healthUrl, Number(process.env.BENCHMARK_STARTUP_TIMEOUT_MS || 30_000));
  if (!ready) {
    try { localChild.kill('SIGTERM'); } catch (_) {}
    throw new Error(`Không tự khởi động được server benchmark. ${stderr.trim().slice(-1200)}`);
  }
  return { autostarted: true, pid: localChild.pid };
}

async function runLoadTier(concurrency, seconds) {
  const url = target + endpoint;
  const latencies = [];
  const statuses = {};
  let ok = 0, fail = 0, total = 0;
  const errors = {};
  const end = Date.now() + seconds * 1000;
  async function worker() {
    while (Date.now() < end) {
      const r = await requestOnce(url);
      total++;
      latencies.push(r.ms);
      statuses[r.status] = (statuses[r.status] || 0) + 1;
      if (r.ok) ok++; else {
        fail++;
        if (r.error) errors[r.error] = (errors[r.error] || 0) + 1;
      }
    }
  }
  const before = systemSnapshot();
  const started = Date.now();
  await Promise.all(Array.from({ length: concurrency }, worker));
  const elapsedSeconds = Math.max(0.001, (Date.now() - started) / 1000);
  const after = systemSnapshot();
  latencies.sort((a, b) => a - b);
  return {
    concurrency, seconds, elapsedSeconds: Number(elapsedSeconds.toFixed(2)), total, ok, fail,
    errorRatePct: Number((fail / Math.max(1, total) * 100).toFixed(2)),
    rps: Number((total / elapsedSeconds).toFixed(1)),
    p50Ms: Number(percentile(latencies, .50).toFixed(1)),
    p95Ms: Number(percentile(latencies, .95).toFixed(1)),
    p99Ms: Number(percentile(latencies, .99).toFixed(1)),
    maxMs: Number((latencies[latencies.length - 1] || 0).toFixed(1)), statuses, errors,
    systemBefore: before, systemAfter: after
  };
}

function runFunctionalChecks() {
  const scripts = [
    ['remote-worker', 'scripts/test-platform-v10120.js'],
    ['worker-autoscale', 'scripts/test-platform-v10130.js'],
    ['resumable-upload', 'scripts/test-platform-v10140.js'],
    ['smart-dedupe-cache', 'scripts/test-platform-v10150.js'],
    ['production-monitor', 'scripts/test-platform-v10160.js'],
    ['recovery-security', 'scripts/test-platform-v10200.js']
  ];
  return scripts.map(([name, rel]) => {
    const r = spawnSync(process.execPath, [path.join(ROOT, rel)], { cwd: ROOT, env: { ...process.env }, encoding: 'utf8', timeout: 60_000 });
    return {
      name,
      pass: r.status === 0,
      exitCode: r.status,
      output: String((r.stdout || '') + (r.stderr || '')).trim().split(/\r?\n/).slice(-8).join('\n')
    };
  });
}

function grade(report) {
  const loads = report.load || [];
  const worstErr = Math.max(0, ...loads.map(x => x.errorRatePct));
  const worstP95 = Math.max(0, ...loads.map(x => x.p95Ms));
  const functionsOk = report.functional.every(x => x.pass);
  let status = 'PASS';
  const notes = [];
  if (!functionsOk) { status = 'FAIL'; notes.push('Có functional check thất bại; sửa trước khi đo tải production.'); }
  if (worstErr > 5) { status = 'FAIL'; notes.push('Tỷ lệ lỗi vượt 5%.'); }
  else if (worstErr > 1 && status !== 'FAIL') { status = 'WARN'; notes.push('Tỷ lệ lỗi vượt 1%.'); }
  if (worstP95 > 1500 && status !== 'FAIL') { status = 'WARN'; notes.push('p95 vượt 1.5 giây ở ít nhất một tầng.'); }
  else if (worstP95 > 750) notes.push('p95 bắt đầu cao; nên xem CPU/RAM/network trước khi tăng user.');
  if (!notes.length) notes.push('HTTP health/load ổn trong các tầng đã chạy; tiếp theo benchmark job media thật trên 2 VPS.');
  return { status, worstErrorRatePct: worstErr, worstP95Ms: worstP95, notes };
}
function txtReport(r) {
  const out = [];
  out.push(`QTB.AI ${r.version} Benchmark Report`, `Created: ${r.createdAt}`, `Target: ${r.target}`, `Mode: ${r.targetMode}`, '');
  out.push('FUNCTIONAL CHECKS');
  for (const f of r.functional) out.push(`- ${f.pass ? 'PASS' : 'FAIL'} ${f.name}`);
  out.push('', 'LOAD TIERS');
  for (const x of r.load) out.push(`- c=${x.concurrency} ${x.seconds}s | rps=${x.rps} | fail=${x.fail}/${x.total} (${x.errorRatePct}%) | p50=${x.p50Ms}ms p95=${x.p95Ms}ms p99=${x.p99Ms}ms | RAM ${x.systemAfter.usedRamPct}% load1=${x.systemAfter.loadAvg1m}`);
  out.push('', `RESULT: ${r.grade.status}`);
  for (const n of r.grade.notes) out.push(`- ${n}`);
  out.push('', 'Gợi ý: chạy lại trên Core VPS bằng BENCHMARK_URL, rồi chạy job Vietsub/render thật để so dashboard Worker.');
  return out.join('\n') + '\n';
}

(async () => {
  fs.mkdirSync(reportDir, { recursive: true });
  let targetInfo = null;
  try {
    targetInfo = await ensureTarget();
    const tiers = parseTiers();
    const seconds = parseSeconds(tiers);
    const functional = skipFunctional ? [] : runFunctionalChecks();
    const load = [];
    for (let i = 0; i < tiers.length; i++) {
      console.log(`▶ Benchmark ${tiers[i]} concurrent / ${seconds[i]}s ...`);
      const result = await runLoadTier(tiers[i], seconds[i]);
      load.push(result);
      console.log(`  RPS ${result.rps} | p95 ${result.p95Ms}ms | lỗi ${result.errorRatePct}%`);
      if (result.errorRatePct > 10 && !/^(1|true|yes)$/i.test(String(process.env.BENCHMARK_CONTINUE_ON_HIGH_ERROR || ''))) {
        console.log('⚠️  Dừng tăng tải vì tỷ lệ lỗi > 10%.');
        break;
      }
      await sleep(700);
    }
    const report = {
      schema: 1,
      version: pkg.version,
      createdAt: new Date().toISOString(),
      target: target + endpoint,
      targetMode: targetInfo.autostarted ? 'local-autostart' : (isLoopback(target) ? 'local-existing' : 'remote-explicit'),
      host: { platform: process.platform, arch: process.arch, node: process.version, hostname: os.hostname(), cpuModel: os.cpus()[0]?.model || 'unknown', cpuCount: os.cpus().length, totalRamMb: Math.round(os.totalmem()/1024/1024) },
      functional,
      load
    };
    report.grade = grade(report);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const jsonPath = path.join(reportDir, `benchmark-${stamp}.json`);
    const txtPath = path.join(reportDir, `benchmark-${stamp}.txt`);
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
    fs.writeFileSync(txtPath, txtReport(report));
    fs.writeFileSync(path.join(reportDir, 'latest.json'), JSON.stringify(report, null, 2));
    fs.writeFileSync(path.join(reportDir, 'latest.txt'), txtReport(report));
    console.log(`\n✅ Benchmark ${report.grade.status}`);
    console.log(`Report JSON: ${jsonPath}`);
    console.log(`Report TXT : ${txtPath}`);
    if (report.grade.status === 'FAIL') process.exitCode = 1;
  } catch (e) {
    console.error('❌ Benchmark lỗi:', e && e.message ? e.message : e);
    process.exitCode = 1;
  } finally {
    if (localChild && !localChild.killed) {
      try { localChild.kill('SIGTERM'); } catch (_) {}
      await sleep(400);
      try { if (!localChild.killed) localChild.kill('SIGKILL'); } catch (_) {}
    }
    if (tempDataDir) { try { fs.rmSync(tempDataDir, { recursive: true, force: true }); } catch (_) {} }
  }
})();
