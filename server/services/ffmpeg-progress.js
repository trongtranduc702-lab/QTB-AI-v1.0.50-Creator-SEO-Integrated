'use strict';

const { spawn } = require('child_process');

function timeToSeconds(value) {
  const match = String(value || '').match(/^(\d+):(\d+):(\d+(?:\.\d+)?)$/);
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function runFfmpeg({ command = 'ffmpeg', args = [], duration = 0, onProgress = null, onSpawn = null, stderrLimit = 12000 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, { windowsHide: true });
      if (typeof onSpawn === 'function') { try { onSpawn(child); } catch (_) {} }
    } catch (error) {
      resolve({ code: null, error, stderr: '' });
      return;
    }

    let stderr = '';
    let stdoutBuffer = '';
    let lastProgress = -1;

    const report = (seconds) => {
      if (!(duration > 0) || !(seconds >= 0)) return;
      const pct = Math.max(0, Math.min(99, Math.round(seconds / duration * 100)));
      if (pct === lastProgress) return;
      lastProgress = pct;
      if (typeof onProgress === 'function') {
        try { onProgress(pct); } catch (_) {}
      }
    };

    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        stdoutBuffer += chunk.toString();
        const lines = stdoutBuffer.split(/\r?\n/);
        stdoutBuffer = lines.pop() || '';
        for (const line of lines) {
          const idx = line.indexOf('=');
          if (idx < 0) continue;
          const key = line.slice(0, idx);
          const value = line.slice(idx + 1);
          if (key === 'out_time') report(timeToSeconds(value));
          else if (key === 'out_time_ms') report(Number(value) / 1000000);
          else if (key === 'out_time_us') report(Number(value) / 1000000);
          else if (key === 'progress' && value === 'end' && typeof onProgress === 'function') {
            try { onProgress(100); } catch (_) {}
          }
        }
      });
    }

    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
        if (stderr.length > stderrLimit) stderr = stderr.slice(-stderrLimit);
      });
    }

    let settled = false;
    const done = (payload) => {
      if (settled) return;
      settled = true;
      resolve({ child, stderr, ...payload });
    };

    child.on('error', (error) => done({ code: null, error }));
    child.on('close', (code, signal) => done({ code, signal, error: null }));
  });
}

module.exports = { runFfmpeg, timeToSeconds };
