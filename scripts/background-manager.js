'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { findQtbProcesses, stopAllQtbProcesses } = require('./qtb-processes');

const root = path.resolve(__dirname, '..');
const runtimeDir = path.join(root, '.runtime');
const logsDir = path.join(root, 'logs');
const pidFile = path.join(runtimeDir, 'qtb-ai.pid');
const logFile = path.join(logsDir, 'qtb-ai.log');
const action = String(process.argv[2] || 'status').toLowerCase();
fs.mkdirSync(runtimeDir, { recursive: true });
fs.mkdirSync(logsDir, { recursive: true });

function readPid() {
  try { return Number(fs.readFileSync(pidFile, 'utf8').trim()); } catch { return 0; }
}
function alive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function cleanup() { try { fs.unlinkSync(pidFile); } catch {} }

function start() {
  // Trên Windows, một bản QTB.AI đã chạy nền từ thư mục cũ vẫn có thể sống
  // sau khi người dùng copy/giải nén project sang chỗ khác. Dừng đúng các process
  // QTB.AI cũ trước khi tạo supervisor mới để không còn vòng lặp EADDRINUSE.
  if (process.platform === 'win32') {
    const stopped = stopAllQtbProcesses({ excludePids: [process.pid, process.ppid] });
    if (stopped.length) console.log(`[QTB.AI] Đã dừng ${stopped.length} process QTB.AI cũ.`);
  } else {
    const oldPid = readPid();
    if (alive(oldPid)) {
      console.log(`[OK] QTB.AI đang chạy nền, PID ${oldPid}.`);
      return;
    }
  }

  cleanup();
  const output = fs.openSync(logFile, 'a');
  fs.appendFileSync(logFile, `\n===== START ${new Date().toISOString()} =====\n`);
  const child = spawn(process.execPath, [path.join(root, 'scripts', 'server-supervisor.js')], {
    cwd: root,
    detached: true,
    windowsHide: true,
    env: { ...process.env, NODE_ENV: process.env.NODE_ENV || 'development' },
    stdio: ['ignore', output, output]
  });
  child.unref();
  fs.closeSync(output);
  fs.writeFileSync(pidFile, String(child.pid));
  console.log(`[OK] QTB.AI đã chạy nền, PID ${child.pid}.`);
  console.log(`[OK] Mở http://localhost:${process.env.PORT || 3000}`);
  console.log(`[LOG] ${logFile}`);
}

function stop() {
  if (process.platform === 'win32') {
    const stopped = stopAllQtbProcesses({ excludePids: [process.pid, process.ppid] });
    cleanup();
    if (stopped.length) console.log(`[OK] Đã dừng ${stopped.length} process QTB.AI.`);
    else console.log('[OK] QTB.AI hiện không chạy nền.');
    return;
  }

  const pid = readPid();
  if (!alive(pid)) {
    cleanup();
    console.log('[OK] QTB.AI hiện không chạy nền.');
    return;
  }
  try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch {} }
  cleanup();
  console.log('[OK] Đã dừng QTB.AI.');
}

function status() {
  if (process.platform === 'win32') {
    const items = findQtbProcesses();
    if (!items.length) {
      cleanup();
      console.log('[DUNG] QTB.AI chưa chạy nền.');
      process.exitCode = 1;
      return;
    }
    const supervisors = items.filter(x => x.kind === 'supervisor');
    const servers = items.filter(x => x.kind === 'server');
    console.log(`[OK] QTB.AI đang chạy: ${supervisors.length} supervisor, ${servers.length} server.`);
    for (const item of items) console.log(` - PID ${item.pid}: ${item.kind} (${item.root})`);
    return;
  }

  const pid = readPid();
  if (alive(pid)) console.log(`[OK] QTB.AI đang chạy nền, PID ${pid}, http://localhost:${process.env.PORT || 3000}`);
  else { cleanup(); console.log('[DUNG] QTB.AI chưa chạy nền.'); process.exitCode = 1; }
}

function logs() {
  if (!fs.existsSync(logFile)) return console.log('Chưa có log.');
  const lines = fs.readFileSync(logFile, 'utf8').split(/\r?\n/).slice(-120).join('\n');
  console.log(lines);
  console.log(`\n[LOG FILE] ${logFile}`);
}

({ start, stop, status, logs }[action] || status)();
