const fs = require('fs');
const { loadEnv } = require('../services/env-loader');
loadEnv();

const background = require('../services/vietsub-background');
const { processVietsubJob } = require('../services/vietsub-processor');

async function main() {
  const jobId = String(process.argv[2] || '');
  if (!background.validJobId(jobId)) process.exit(2);

  const payload = background.readPayload(jobId);
  if (!payload) process.exit(3);

  const lock = background.lockPath(jobId);
  let fd;
  try {
    fd = fs.openSync(lock, 'wx');
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), 'utf8');
  } catch (_) {
    process.exit(0);
  }

  let status = background.readStatus(jobId) || {
    id: jobId,
    userId: payload.userId,
    coinCost: payload.cost,
    status: 'queued',
    log: '',
    files: []
  };

  const updateStatus = (next) => {
    status = background.writeStatus(jobId, { ...status, ...next, workerPid: next.workerPid === null ? null : process.pid });
  };

  const cleanup = () => {
    try { if (fd !== undefined) fs.closeSync(fd); } catch (_) {}
    try { fs.unlinkSync(lock); } catch (_) {}
  };

  const markInterrupted = (signal) => {
    try {
      const live = background.readStatus(jobId) || status;
      background.writeStatus(jobId, { ...live, phase:'interrupted', interruptedAt:new Date().toISOString(), interruptSignal:signal, workerPid:null, recovered:true });
    } catch (_) {}
  };
  process.on('SIGTERM', () => { markInterrupted('SIGTERM'); cleanup(); process.exit(143); });
  process.on('SIGINT', () => { markInterrupted('SIGINT'); cleanup(); process.exit(130); });

  try {
    await processVietsubJob(payload, { updateStatus });
  } catch (error) {
    updateStatus({
      status: 'failed',
      error: error && error.message ? error.message : String(error),
      completedAt: new Date().toISOString(),
      workerPid: null
    });
  } finally {
    cleanup();
    try { background.startQueuedJobs(); } catch (_) {}
  }
}

main().then(() => process.exit(0)).catch(() => process.exit(1));
