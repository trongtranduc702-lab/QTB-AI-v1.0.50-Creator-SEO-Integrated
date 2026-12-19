'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const storage = require('../storage');

const active = new Map();
const FFMPEG = String(process.env.FFMPEG_PATH || process.env.QTB_FFMPEG_BIN || 'ffmpeg');
const TIMEOUT_MS = Math.max(60_000, Number(process.env.QTB_CREATOR_PROXY_TIMEOUT_MS || 15 * 60_000));

function safeId(value) {
  return /^[a-zA-Z0-9_-]{8,80}$/.test(String(value || '')) ? String(value) : '';
}
function proxyId(ownerId, sourceRef) {
  return `src_${crypto.createHash('sha256').update(`${ownerId}|${sourceRef}`).digest('hex').slice(0,24)}`;
}
function dirFor(id) { return path.join(storage.PREVIEWS_DIR, id); }
function statusPath(id) { return path.join(dirFor(id), 'status.json'); }
function outputPath(id) { return path.join(dirFor(id), 'preview.mp4'); }
function ownerPath(id) { return path.join(dirFor(id), '.owner.json'); }
function readJson(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } }
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive:true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
function publicView(state) {
  if (!state) return null;
  return {
    id: state.id,
    status: state.status,
    progress: Number(state.progress || 0),
    createdAt: state.createdAt || null,
    updatedAt: state.updatedAt || null,
    error: state.error || null,
    url: state.status === 'ready' ? `/previews/${encodeURIComponent(state.id)}/preview.mp4` : null,
  };
}
function read(ownerId, id) {
  id = safeId(id); if (!id) return null;
  const owner = readJson(ownerPath(id));
  if (!owner || String(owner.ownerId || '') !== String(ownerId || '')) return null;
  const state = readJson(statusPath(id));
  if (!state) return null;
  if (state.status === 'ready' && !fs.existsSync(outputPath(id))) return {...state,status:'failed',error:'Proxy preview không còn tồn tại.'};
  return state;
}
function isVideo(shared) {
  const mime = String(shared?.meta?.mime || '').toLowerCase();
  const name = String(shared?.meta?.name || shared?.path || '').toLowerCase();
  return mime.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(name);
}
function start(ownerId, shared) {
  if (!ownerId || !shared?.ref || !shared?.path || !fs.existsSync(shared.path)) throw new Error('Video nguồn không hợp lệ.');
  if (!isVideo(shared)) throw new Error('Proxy preview chỉ hỗ trợ video.');
  const id = proxyId(ownerId, shared.ref);
  const dir = dirFor(id); fs.mkdirSync(dir, { recursive:true });
  writeJson(ownerPath(id), { ownerId:String(ownerId), sourceRef:String(shared.ref), createdAt:Date.now() });
  const out = outputPath(id);
  const current = read(ownerId, id);
  if (current?.status === 'ready' && fs.existsSync(out)) return publicView(current);
  if (active.has(id)) return publicView(current || {id,status:'processing',progress:5,createdAt:Date.now(),updatedAt:Date.now()});

  const createdAt = current?.createdAt || Date.now();
  const state = { id, ownerId:String(ownerId), sourceRef:String(shared.ref), status:'processing', progress:5, createdAt, updatedAt:Date.now(), error:null };
  writeJson(statusPath(id), state);
  const tmp = path.join(dir, 'preview.tmp.mp4');
  try { fs.rmSync(tmp, { force:true }); } catch (_) {}
  const args = [
    '-y','-hide_banner','-loglevel','error','-i',shared.path,
    '-map','0:v:0','-map','0:a?',
    '-vf',"scale='min(960,iw)':-2,fps=30",
    '-c:v','libx264','-preset','veryfast','-crf','28','-pix_fmt','yuv420p',
    '-c:a','aac','-b:a','96k','-movflags','+faststart',tmp
  ];
  let stderr = '';
  const child = spawn(FFMPEG, args, { windowsHide:true, stdio:['ignore','ignore','pipe'] });
  active.set(id, child);
  const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} }, TIMEOUT_MS);
  timer.unref?.();
  child.stderr.on('data', chunk => { stderr = (stderr + String(chunk || '')).slice(-6000); });
  child.once('error', error => finish(false, error.message));
  child.once('exit', code => finish(code === 0 && fs.existsSync(tmp), code === 0 ? '' : (stderr.trim() || `FFmpeg exit ${code}`)));
  let finished = false;
  function finish(ok, error) {
    if (finished) return; finished = true; clearTimeout(timer); active.delete(id);
    if (ok) {
      try { fs.renameSync(tmp, out); } catch (e) { ok = false; error = e.message; }
    }
    if (!ok) { try { fs.rmSync(tmp, { force:true }); } catch (_) {} }
    writeJson(statusPath(id), { ...state, status:ok?'ready':'failed', progress:ok?100:0, updatedAt:Date.now(), error:ok?null:String(error || 'Không tạo được proxy preview.').slice(0,1000) });
  }
  return publicView(state);
}

module.exports = { start, read, publicView, proxyId, _test:{isVideo,safeId} };
