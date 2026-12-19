'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const name = '.qtb-core-writer.json';
function inspect(root) { try { return JSON.parse(fs.readFileSync(path.join(root, name), 'utf8')); } catch (_) { return null; } }
function pidState(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return 'unknown';
  try { process.kill(pid, 0); return 'running'; }
  catch (err) { if (err.code === 'ESRCH') return 'stopped'; return 'unknown'; }
}
function status(root) {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) return { state: 'unlocked', root, file };
  const lock = inspect(root);
  if (!lock || typeof lock !== 'object') return { state: 'unknown', root, file, reason: 'Không đọc được khóa' };
  const state = lock.hostname === os.hostname() ? pidState(lock.pid) : 'remote';
  return { state, root, file, hostname: lock.hostname, pid: lock.pid, mode: lock.mode, createdAt: lock.createdAt };
}
function acquire(root, mode = 'app') {
  fs.mkdirSync(root, { recursive: true });
  const file = path.join(root, name), token = crypto.randomBytes(16).toString('hex');
  const record = { hostname: os.hostname(), pid: process.pid, token, mode, createdAt: new Date().toISOString() };
  let fd;
  try { fd = fs.openSync(file, 'wx', 0o600); }
  catch (err) {
    if (err.code !== 'EEXIST') throw err;
    const info = status(root);
    const error = new Error(`DATA_DIR đang có khóa ghi (PID ${info.pid || '?'}, máy ${info.hostname || '?'}, trạng thái ${info.state}). Chỉ chạy một web app. Chạy npm run lock:status để kiểm tra; xem hướng dẫn PID trước khi gỡ khóa.`);
    error.code = 'QTB_WRITER_LOCKED'; throw error;
  }
  try { fs.writeFileSync(fd, JSON.stringify(record)); }
  catch (err) { try { fs.unlinkSync(file); } catch (_) {} throw err; }
  finally { fs.closeSync(fd); }
  return () => { const current = inspect(root); if (current?.token === token) fs.rmSync(file, { force: true }); };
}
function releaseStopped(root, confirmation) {
  if (confirmation !== 'ALL-WRITERS-STOPPED') throw Error('Cần xác nhận ALL-WRITERS-STOPPED.');
  const info = status(root);
  if (info.state === 'running') throw Error('Tiến trình giữ khóa vẫn đang chạy.');
  if (info.state === 'unknown') throw Error('Không xác định được trạng thái PID hoặc nội dung khóa; không tự gỡ khóa.');
  fs.rmSync(path.join(root, name), { force: true }); return { released: true };
}
module.exports = { name, inspect, status, acquire, releaseStopped };
