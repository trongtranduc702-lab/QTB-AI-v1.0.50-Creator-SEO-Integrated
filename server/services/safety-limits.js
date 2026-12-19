/**
 * safety-limits.js — giới hạn chống spam / cháy API cho tool video.
 * Đặt 0 trong .env để tắt từng giới hạn.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const downloaderTools = require('./downloader-tools');

function numEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const n = Number(String(raw).trim());
  return Number.isFinite(n) ? n : fallback;
}
function on(v) { return Number.isFinite(v) && v > 0; }
function startOfDay() { const d = new Date(); d.setHours(0,0,0,0); return d; }
function startOfMonth() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); }
function since(iso, start) { const t = new Date(iso || 0).getTime(); return Number.isFinite(t) && t >= start.getTime(); }

function limits() {
  return {
    maxDownloadItemsPerJob: Math.floor(numEnv('MAX_DOWNLOAD_ITEMS_PER_JOB', 1)),
    maxDownloadsPerUserDay: Math.floor(numEnv('MAX_DOWNLOADS_PER_USER_DAY', 30)),
    maxDownloadsPerUserMonth: Math.floor(numEnv('MAX_DOWNLOADS_PER_USER_MONTH', 600)),
    maxDownloadVideoSeconds: Math.floor(numEnv('MAX_DOWNLOAD_VIDEO_SECONDS', 14400)),
    maxDownloadFileMb: Math.floor(numEnv('MAX_DOWNLOAD_FILE_MB', 2048)),
    maxUploadFileMb: Math.floor(numEnv('MAX_UPLOAD_FILE_MB', 2048)),
    maxVietsubVideoSeconds: Math.floor(numEnv('MAX_VIETSUB_VIDEO_SECONDS', 14400)),
  };
}

function countDownloads(db, userId, start) {
  return (db.downloads || []).filter(d => d.userId === userId && since(d.createdAt, start)).length;
}

function checkDownloadStart(db, userId, requestedCount) {
  const l = limits();
  const count = Math.max(1, Number(requestedCount) || 1);
  if (on(l.maxDownloadItemsPerJob) && count > l.maxDownloadItemsPerJob) {
    return { ok:false, error:`Mỗi lần chỉ cho tải tối đa ${l.maxDownloadItemsPerJob} video để tránh cháy API.` };
  }
  const today = countDownloads(db, userId, startOfDay());
  const month = countDownloads(db, userId, startOfMonth());
  if (on(l.maxDownloadsPerUserDay) && today + count > l.maxDownloadsPerUserDay) {
    return { ok:false, error:`Bạn đã đạt giới hạn tải hôm nay (${today}/${l.maxDownloadsPerUserDay}). Hãy thử lại ngày mai.` };
  }
  if (on(l.maxDownloadsPerUserMonth) && month + count > l.maxDownloadsPerUserMonth) {
    return { ok:false, error:`Bạn đã đạt giới hạn tải tháng này (${month}/${l.maxDownloadsPerUserMonth}).` };
  }
  return { ok:true };
}

function ffprobePath() {
  const ev = String(process.env.FFPROBE_PATH || '').trim();
  if (ev) return ev;
  if (downloaderTools.FFMPEG && downloaderTools.FFMPEG !== 'ffmpeg') {
    const dir = path.dirname(downloaderTools.FFMPEG);
    const p1 = path.join(dir, process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
    if (fs.existsSync(p1)) return p1;
  }
  return 'ffprobe';
}

function probeDuration(file) {
  try {
    const r = spawnSync(ffprobePath(), ['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',file], { encoding:'utf8', timeout:8000, windowsHide:true });
    const d = parseFloat(String(r.stdout || '').trim());
    return Number.isFinite(d) ? d : 0;
  } catch (e) { return 0; }
}

function validateDownloadedFiles(outDir) {
  const l = limits();
  const files = fs.readdirSync(outDir).filter(f => /\.(mp4|webm|mov|mkv)$/i.test(f));
  for (const f of files) {
    const full = path.join(outDir, f);
    const sizeMb = fs.statSync(full).size / 1024 / 1024;
    if (on(l.maxDownloadFileMb) && sizeMb > l.maxDownloadFileMb) {
      return { ok:false, error:`Video quá lớn (${sizeMb.toFixed(1)}MB). Giới hạn hiện tại là ${l.maxDownloadFileMb}MB để bảo vệ server.` };
    }
    const dur = probeDuration(full);
    if (on(l.maxDownloadVideoSeconds) && dur > l.maxDownloadVideoSeconds) {
      return { ok:false, error:`Video dài ${Math.round(dur)} giây, vượt giới hạn ${l.maxDownloadVideoSeconds} giây. Hãy dùng video ngắn hơn.` };
    }
  }
  return { ok:true };
}

function checkUploadedVideo({ sizeMB, durationSec }) {
  const l = limits();
  if (on(l.maxUploadFileMb) && Number(sizeMB) > l.maxUploadFileMb) {
    return { ok:false, error:`File quá lớn (${Number(sizeMB).toFixed(1)}MB). Giới hạn hiện tại là ${l.maxUploadFileMb}MB.` };
  }
  if (on(l.maxVietsubVideoSeconds) && Number(durationSec) > l.maxVietsubVideoSeconds) {
    return { ok:false, error:`Video dài ${Math.round(Number(durationSec))} giây, vượt giới hạn Vietsub ${l.maxVietsubVideoSeconds} giây.` };
  }
  return { ok:true };
}

module.exports = { limits, checkDownloadStart, validateDownloadedFiles, checkUploadedVideo };
