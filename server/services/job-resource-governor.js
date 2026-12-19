'use strict';

const os = require('os');
const fs = require('fs');

function envNumber(name, fallback, min = -Infinity, max = Infinity) {
  const n = Number(process.env[name]);
  const value = Number.isFinite(n) ? n : fallback;
  return Math.max(min, Math.min(max, value));
}

function envBool(name, fallback = true) {
  const raw = String(process.env[name] == null ? '' : process.env[name]).trim().toLowerCase();
  if (!raw) return !!fallback;
  return !['0','false','no','off'].includes(raw);
}

function thermalC() {
  if (process.platform !== 'linux') return null;
  try {
    const root='/sys/class/thermal';
    const dirs=fs.readdirSync(root).filter(x=>/^thermal_zone\d+$/.test(x));
    const values=[];
    for (const d of dirs) {
      try {
        const raw=Number(fs.readFileSync(`${root}/${d}/temp`,'utf8').trim());
        const c=raw>1000?raw/1000:raw;
        if (Number.isFinite(c) && c>0 && c<150) values.push(c);
      } catch (_) {}
    }
    return values.length ? Math.max(...values) : null;
  } catch (_) { return null; }
}

function configuredOrAuto(name) {
  const raw=String(process.env[name] == null ? 'auto' : process.env[name]).trim().toLowerCase();
  if (!raw || raw === 'auto') return null;
  const n=Number(raw);
  return Number.isFinite(n) && n>0 ? Math.floor(n) : null;
}

function recommendedConcurrency(kind='media', { minimum=1, maximum=8, fallback=2 } = {}) {
  if (!envBool('QTB_SMART_CONCURRENCY', true)) return Math.max(minimum, Math.min(maximum, Math.floor(fallback)));
  const cpus=Math.max(1,(os.cpus()||[]).length||1);
  const total=Math.max(1,Number(os.totalmem()||1));
  const reserveCores=Math.max(0, Math.floor(envNumber('QTB_WORKER_RESERVE_CORES', 1, 0, Math.max(0,cpus-1))));
  const cpuUse=envNumber('QTB_WORKER_CPU_UTILIZATION', 0.75, 0.25, 1);
  const cpuSlots=Math.max(minimum, Math.floor(Math.max(1, cpus-reserveCores) * cpuUse));
  const reserveMb=envNumber('QTB_WORKER_RESERVE_MEMORY_MB', 1536, 256, 131072);
  const memPerDefault=String(kind).toLowerCase()==='vietsub' ? 2048 : 1536;
  const memPerMb=envNumber(`QTB_${String(kind).toUpperCase().replace(/[^A-Z0-9]+/g,'_')}_MEMORY_PER_JOB_MB`, memPerDefault, 256, 32768);
  const usable=Math.max(0, total - reserveMb*1024*1024);
  const memorySlots=Math.max(minimum, Math.floor(usable/(memPerMb*1024*1024)));
  return Math.max(minimum, Math.min(maximum, cpuSlots, memorySlots));
}

function capacityPlan() {
  return {
    smartConcurrency: envBool('QTB_SMART_CONCURRENCY', true),
    media: recommendedConcurrency('media',{minimum:1,maximum:8,fallback:2}),
    vietsub: recommendedConcurrency('vietsub',{minimum:1,maximum:8,fallback:1}),
    reserveCores: Math.max(0,Math.floor(envNumber('QTB_WORKER_RESERVE_CORES',1,0,64))),
    reserveMemoryMb: Math.round(envNumber('QTB_WORKER_RESERVE_MEMORY_MB',1536,256,131072)),
    cpuUtilizationTarget: envNumber('QTB_WORKER_CPU_UTILIZATION',0.75,0.25,1)
  };
}

function snapshot() {
  const cpus = Math.max(1, (os.cpus() || []).length || 1);
  const load = os.loadavg ? Number(os.loadavg()[0] || 0) : 0;
  const cpuLoadRatio = load > 0 ? load / cpus : 0;
  const total = Math.max(1, Number(os.totalmem() || 1));
  const free = Math.max(0, Number(os.freemem() || 0));
  const memoryUsedRatio = Math.max(0, Math.min(1, 1 - free / total));
  const temperatureC = thermalC();

  const highMem = envNumber('QTB_RESOURCE_HIGH_MEMORY_RATIO', 0.86, 0.5, 0.99);
  const criticalMem = envNumber('QTB_RESOURCE_CRITICAL_MEMORY_RATIO', 0.93, highMem, 0.999);
  const highCpu = envNumber('QTB_RESOURCE_HIGH_CPU_RATIO', 0.9, 0.2, 4);
  const criticalCpu = envNumber('QTB_RESOURCE_CRITICAL_CPU_RATIO', 1.15, highCpu, 8);
  const highTemp = envNumber('QTB_RESOURCE_HIGH_TEMP_C', 82, 40, 120);
  const criticalTemp = envNumber('QTB_RESOURCE_CRITICAL_TEMP_C', 90, highTemp, 130);

  let pressure = 'normal';
  if (memoryUsedRatio >= criticalMem || cpuLoadRatio >= criticalCpu || (temperatureC != null && temperatureC >= criticalTemp)) pressure = 'critical';
  else if (memoryUsedRatio >= highMem || cpuLoadRatio >= highCpu || (temperatureC != null && temperatureC >= highTemp)) pressure = 'high';

  return {
    pressure,
    cpuLoadRatio: Number(cpuLoadRatio.toFixed(3)),
    memoryUsedRatio: Number(memoryUsedRatio.toFixed(3)),
    freeMemoryBytes: free,
    totalMemoryBytes: total,
    cpuCount: cpus,
    temperatureC: temperatureC == null ? null : Number(temperatureC.toFixed(1)),
    sampledAt: new Date().toISOString()
  };
}

function adaptiveLimit(base, { minimum = 1 } = {}) {
  const raw = Math.max(minimum, Math.floor(Number(base) || minimum));
  const state = snapshot();
  let factor = 1;
  if (state.pressure === 'high') factor = envNumber('QTB_RESOURCE_HIGH_CONCURRENCY_FACTOR', 0.5, 0.1, 1);
  if (state.pressure === 'critical') factor = envNumber('QTB_RESOURCE_CRITICAL_CONCURRENCY_FACTOR', 0.25, 0.05, 1);
  return {
    base: raw,
    effective: Math.max(minimum, Math.floor(raw * factor)),
    factor,
    ...state
  };
}

function timeoutMs(kind, fallbackMinutes = 30) {
  const key = `QTB_${String(kind || 'JOB').toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_TIMEOUT_MINUTES`;
  const minutes = envNumber(key, envNumber('QTB_JOB_TIMEOUT_MINUTES', fallbackMinutes, 1, 1440), 1, 1440);
  return Math.round(minutes * 60 * 1000);
}

function perUserLimit(kind, fallback = 1) {
  const key = `QTB_${String(kind || 'JOB').toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_PER_USER_CONCURRENCY`;
  return Math.max(1, Math.min(16, Math.floor(envNumber(key, fallback, 1, 16))));
}

function retryPolicy(kind, { maxAttempts = 2, baseDelayMs = 3000, maxDelayMs = 60000 } = {}) {
  const prefix = `QTB_${String(kind || 'JOB').toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
  return {
    maxAttempts: Math.max(1, Math.min(10, Math.floor(envNumber(`${prefix}_MAX_ATTEMPTS`, maxAttempts, 1, 10)))),
    baseDelayMs: Math.max(250, Math.floor(envNumber(`${prefix}_RETRY_BASE_MS`, baseDelayMs, 250, 10 * 60 * 1000))),
    maxDelayMs: Math.max(1000, Math.floor(envNumber(`${prefix}_RETRY_MAX_MS`, maxDelayMs, 1000, 60 * 60 * 1000)))
  };
}

function retryDelayMs(attempt, policy) {
  const p = policy || retryPolicy('job');
  const n = Math.max(1, Math.floor(Number(attempt) || 1));
  return Math.min(p.maxDelayMs, p.baseDelayMs * Math.pow(2, Math.max(0, n - 1)));
}

function resourceSummary(baseByKind = {}) {
  const state = snapshot();
  const effective = {};
  for (const [kind, base] of Object.entries(baseByKind)) effective[kind] = adaptiveLimit(base).effective;
  return { ...state, effective };
}

module.exports = {
  snapshot,
  adaptiveLimit,
  timeoutMs,
  perUserLimit,
  retryPolicy,
  retryDelayMs,
  resourceSummary,
  configuredOrAuto,
  recommendedConcurrency,
  capacityPlan
};
