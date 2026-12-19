/**
 * Tool "Tải Video" — Smart Downloader: yt-dlp trước, cookies, fallback API nếu cấu hình, rồi qua Vietsub.
 *
 *   POST /api/download        { userId, url, quality, cookies }
 *   GET  /api/download/:jobId                       → trạng thái + log (live)
 *   GET  /api/download/admin/all   (Bearer admin)   → lịch sử tải cho admin
 *
 * Cần máy chủ: yt-dlp + ffmpeg trên PATH (hoặc bỏ yt-dlp.exe/ffmpeg.exe vào thư mục dự án).
 * Vietsub dùng OPENAI_API_KEY cho nhận giọng, dịch và các bước AI.
 *
 * ⚠️ Chỉ dùng cho nội dung BẠN CÓ QUYỀN. Không hỗ trợ gỡ logo/đăng lại nội dung người khác.
 */
const express = require("express");
const crypto  = require("crypto");
const path    = require("path");
const fs      = require("fs");
const { spawn, spawnSync, fork } = require("child_process");
const { readDB, writeDB, getUser } = require("../data/db");
const staffAccess = require("../services/staff-access");
const subtitle = require("../services/subtitle");
const videoFx = require("../services/video-fx");
const { friendlyError } = require("../services/friendly-error");
const { DOWNLOADS_DIR, PROJECT_ROOT, DATA_ROOT, resolvePublicUrlPath } = require("../storage");
const usageLimits = require("../services/usage-limits");
const coinLedger = require("../services/coin-ledger");
const safetyLimits = require("../services/safety-limits");
const downloadRunner = require("../services/download-job-runner");
const resourceGovernor = require("../services/job-resource-governor");

const router = express.Router();
function resolveUserId(req, requested) {
  if (req.user && req.user.userId) return req.user.userId;
  return process.env.NODE_ENV === "production" ? null : requested;
}
function canAccessUser(req, userId) {
  return process.env.NODE_ENV !== "production" || !!(req.user && req.user.userId === userId);
}
function asBool(value) {
  if (typeof value === "boolean") return value;
  return ["1", "true", "yes", "on"].includes(String(value || "").toLowerCase());
}
function safeWatermarkBoxes(raw) {
  if (!raw) return [];
  try {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(value)) return [];
    return value.slice(0, 3).map(box => ({
      corner: ["br","bl","tr","tl","moving","scatter","custom"].includes(box && box.corner) ? box.corner : "custom",
      wmX: Number.isFinite(Number(box && box.wmX)) ? Math.max(0, Math.round(Number(box.wmX))) : null,
      wmY: Number.isFinite(Number(box && box.wmY)) ? Math.max(0, Math.round(Number(box.wmY))) : null,
      wmW: Number.isFinite(Number(box && box.wmW)) ? Math.max(10, Math.round(Number(box.wmW))) : null,
      wmH: Number.isFinite(Number(box && box.wmH)) ? Math.max(6, Math.round(Number(box.wmH))) : null,
    }));
  } catch (_) { return []; }
}
function refundDownload(userId, jobId, amount, note) {
  const db = readDB();
  const result = coinLedger.refundCoin(db, {
    userId, amount, feature: "download", type: "refund", sourceId: jobId,
    title: "Hoàn Coin tải video lỗi", note
  });
  if (result.ok) writeDB(db);
  return result;
}

const servicePricing = require("../services/service-pricing");
const downloaderTools = require("../services/downloader-tools");
const YTDLP = downloaderTools.YTDLP;
const FFMPEG = downloaderTools.FFMPEG;

// ── Bảng giá Credits tập trung ở service-pricing ─────────────────────────────
const ASPECT_RATIO  = { "9:16": 9/16, "16:9": 16/9, "1:1": 1, "4:5": 4/5 };

const ASPECT_SIZES  = { "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080], "4:5": [1080, 1350] };
function buildResizeSpec(width, height, keepAR, bgMode, blurStrength = "medium", blurZoom = true) {
  const w = parseInt(width, 10) || 0;
  const h = parseInt(height, 10) || 0;
  const mode = bgMode === "blur" ? "blur" : "black";
  const blurMap = {
    soft:   { blur: "22:8", dark: -0.06, contrast: 1.03, saturation: 0.98 },
    medium: { blur: "32:10", dark: -0.10, contrast: 1.05, saturation: 0.96 },
    strong: { blur: "40:14", dark: -0.14, contrast: 1.07, saturation: 0.94 }
  };
  const cfg = blurMap[blurStrength] || blurMap.medium;
  if (!w && !h) return null;
  if (keepAR && w && h) {
    if (mode === "blur") {
      const zoom = blurZoom ? 1.08 : 1.0;
      const bgW = Math.max(w, Math.round(w * zoom));
      const bgH = Math.max(h, Math.round(h * zoom));
      return {
        kind: "complex",
        filter: `[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=${cfg.blur},eq=brightness=${cfg.dark}:contrast=${cfg.contrast}:saturation=${cfg.saturation}[bg];[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`
      };
    }
    return {
      kind: "vf",
      filter: `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`
    };
  }
  if (w && h) return { kind: "vf", filter: `scale=${w}:${h},setsar=1` };
  if (w) return { kind: "vf", filter: `scale=${w}:-2,setsar=1` };
  if (h) return { kind: "vf", filter: `scale=-2:${h},setsar=1` };
  return null;
}
function buildAspectSpec(aspect, bgMode, blurStrength = "medium", blurZoom = true) {
  const size = ASPECT_SIZES[aspect];
  if (!size) return null;
  return buildResizeSpec(size[0], size[1], true, bgMode, blurStrength, blurZoom);
}

function calcCost({ quality, vietsub, aspect, resize=false, watermarkCount=0, durationSeconds=0 }) {
  return servicePricing.downloadQuote({quality,count:1,aspect,vietsub,resize,watermarkCount,durationSeconds}).coins;
}

function ytFormat(quality) {
  if (!quality || quality === "best") return "bv*+ba/b";
  const h = parseInt(quality, 10);
  if (!h) return "bv*+ba/b";
  return `bv*[height<=${h}]+ba/b[height<=${h}]/b`;
}

function listFiles(dir) {
  try {
    return fs.readdirSync(dir)
      .filter(f => /\.(mp4|webm|mov|mkv|srt)$/i.test(f) && !f.endsWith(".part"))
      .map(f => ({ name: f, url: "/downloads/" + path.basename(dir) + "/" + encodeURIComponent(f) }));
  } catch (e) { return []; }
}

// ── Xử lý file local (bỏ qua yt-dlp, dùng thẳng ffmpeg) ─────────────────────
async function processLocalFile(job, user, cost, jobId, outDir, srcFile, opts) {
  const {
    aspect, aspectBg, vietsub, burnSub, subStyle, srcLang,
    resizeOn, resizeW, resizeH, keepAR, resizeBg,
    bgBlurStrength = "medium", bgBlurZoom = true,
    flipH, rotate, trimStart, trimEnd,
    wmOn, wmBoxes = [], wmCorner, wmMode, wmX, wmY, wmW, wmH,
    append
  } = opts;
  const replaceCurrent = (current, next) => {
    if (!next || !fs.existsSync(next)) throw new Error("Không tạo được file video trung gian.");
    if (current !== srcFile && current !== next) { try { fs.unlinkSync(current); } catch (_) {} }
    return next;
  };
  try {
    let current = srcFile;

    if (aspect !== "original" && ASPECT_RATIO[aspect]) {
      append("\n• Đang đổi tỉ lệ video sang " + aspect + "...\n");
      const spec = buildAspectSpec(aspect, aspectBg, bgBlurStrength, bgBlurZoom);
      const out = path.join(outDir, "aspect.mp4");
      const args = spec.kind === "complex"
        ? ["-y","-i",current,"-filter_complex",spec.filter,"-map","[v]","-map","0:a?","-c:v","libx264","-preset","veryfast","-crf","23","-c:a","aac","-b:a","192k",out]
        : ["-y","-i",current,"-vf",spec.filter,"-c:v","libx264","-preset","veryfast","-crf","23","-c:a","aac","-b:a","192k",out];
      const r = spawnSync(FFMPEG, args, { windowsHide: true });
      if (r.status !== 0 || !fs.existsSync(out)) throw new Error("Đổi tỉ lệ video thất bại.");
      current = replaceCurrent(current, out);
    }

    if (resizeOn) {
      append("\n• Đang resize video...\n");
      const spec = buildResizeSpec(resizeW, resizeH, keepAR, resizeBg, bgBlurStrength, bgBlurZoom);
      if (!spec) throw new Error("Thiếu kích thước resize.");
      const out = path.join(outDir, "resize.mp4");
      const args = spec.kind === "complex"
        ? ["-y","-i",current,"-filter_complex",spec.filter,"-map","[v]","-map","0:a?","-c:v","libx264","-preset","veryfast","-crf","23","-c:a","aac","-b:a","192k",out]
        : ["-y","-i",current,"-vf",spec.filter,"-c:v","libx264","-preset","veryfast","-crf","23","-c:a","aac","-b:a","192k",out];
      const r = spawnSync(FFMPEG, args, { windowsHide: true });
      if (r.status !== 0 || !fs.existsSync(out)) throw new Error("Resize video thất bại.");
      current = replaceCurrent(current, out);
    }

    if (flipH === "1" || (rotate && String(rotate) !== "0")) {
      append("\n• Đang lật/xoay video...\n");
      const filters = [];
      if (flipH === "1") filters.push("hflip");
      const normalized = ((Number(rotate) % 360) + 360) % 360;
      if (normalized === 90) filters.push("transpose=1");
      else if (normalized === 180) filters.push("hflip,vflip");
      else if (normalized === 270) filters.push("transpose=2");
      else if (normalized) filters.push(`rotate=${normalized}*PI/180:ow=rotw(iw):oh=roth(ih)`);
      const out = path.join(outDir, "transform.mp4");
      const r = spawnSync(FFMPEG, ["-y","-i",current,"-vf",filters.join(","),"-c:v","libx264","-preset","veryfast","-crf","23","-c:a","copy",out], { windowsHide: true });
      if (r.status !== 0 || !fs.existsSync(out)) throw new Error("Lật/xoay video thất bại.");
      current = replaceCurrent(current, out);
    }

    if (trimStart > 0 || (trimEnd && Number(trimEnd) > 0)) {
      append("\n• Đang cắt video...\n");
      current = replaceCurrent(current, videoFx.trimVideo(current, { start: Number(trimStart) || 0, end: trimEnd ? Number(trimEnd) : null }));
    }

    if (vietsub) {
      append("\n• Đang tạo Vietsub...\n");
      const result = await subtitle.makeVietsub(current, outDir, burnSub, append, subStyle, srcLang);
      if (result.burnedPath) current = replaceCurrent(current, result.burnedPath);
    }

    if (wmOn) {
      const boxes = wmBoxes.length ? wmBoxes : [{ corner: wmCorner, wmX, wmY, wmW, wmH }];
      append("\n• Đang xử lý " + boxes.length + " vùng watermark...\n");
      for (const box of boxes) current = replaceCurrent(current, videoFx.removeWatermark(current, { ...box, mode: wmMode }));
    }

    const finalPath = path.join(outDir, "output.mp4");
    try { if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath); } catch (_) {}
    try { fs.renameSync(current, finalPath); }
    catch (_) { fs.copyFileSync(current, finalPath); }
    try { if (fs.existsSync(srcFile) && srcFile !== finalPath) fs.unlinkSync(srcFile); } catch (_) {}

    job.files = listFiles(outDir);
    if (!job.files.some(file => /\.mp4$/i.test(file.name))) throw new Error("Không tạo được video kết quả.");
    job.status = "done";
    job.completedAt = new Date().toISOString();
    append("\n✅ Hoàn tất!\n");
    persist({ ...job, log: undefined });
  } catch (e) {
    job.status = "failed";
    job.error = downloaderTools.explainDownloadError(e.message || String(e), job.url) || friendlyError(e.message || String(e));
    job.log += "\n❌ " + job.error + "\n";
    const refunded = refundDownload(job.userId, job.id, cost, job.error);
    job.refunded = refunded.ok;
    job.completedAt = new Date().toISOString();
    persist({ ...job, log: undefined });
  }
}

// ── Bộ nhớ tạm theo dõi tiến trình (log live). Bản ghi cuối lưu vào db.downloads. ─
const jobs = new Map();


async function runFallbackOnly(job, rec, userId, cost, outDir, url, quality, platform, append, trimStart = 0, trimEnd = null) {
  try {
    append("• yt-dlp/ffmpeg chưa sẵn sàng, chuyển sang Smart Fallback Downloader.\n");
    markFallbackUsage(rec, userId, platform, append);
    await downloaderTools.downloadViaFallback({ url, quality, platform, outDir, append });
    let files = listFiles(outDir);
    if (!files.length) throw new Error("Fallback API không tạo được file video.");
    const safe = safetyLimits.validateDownloadedFiles(outDir);
    if (!safe.ok) throw new Error(safe.error);
    if (trimStart > 0 || trimEnd !== null) {
      append("• Đang cắt đoạn đã chọn sau fallback...\n");
      for (const file of files.filter(item => /\.(mp4|webm|mov|mkv)$/i.test(item.name))) {
        const input = path.join(outDir, file.name);
        const output = videoFx.trimVideo(input, { start: trimStart, end: trimEnd, fast: true });
        if (!output || !fs.existsSync(output)) throw new Error("Cắt video sau fallback thất bại.");
        try { if (output !== input) fs.unlinkSync(input); } catch (_) {}
      }
      files = listFiles(outDir);
    }
    job.status = "done";
    job.files = files;
    append("\n✅ Hoàn tất bằng fallback. Video đã sẵn sàng qua Vietsub.\n");
    persist({ ...rec, status: job.status, files: job.files, error: null });
  } catch (e) {
    job.status = "failed";
    const raw = e && e.message ? e.message : String(e);
    job.error = downloaderTools.explainDownloadError(raw, url) || friendlyError(raw);
    append("\n❌ Fallback lỗi: " + job.error + "\n");
    const refunded = refundDownload(userId, rec.id, cost, job.error);
    job.refunded = refunded.ok;
    job.completedAt = new Date().toISOString();
    persist({ ...rec, status: job.status, files: job.files || [], error: job.error, refunded: !!job.refunded, completedAt: job.completedAt });
  }
}

function persist(rec) {
  const db = readDB();
  if (!db.downloads) db.downloads = [];
  const i = db.downloads.findIndex(d => d.id === rec.id);
  if (i >= 0) db.downloads[i] = rec; else db.downloads.push(rec);
  writeDB(db);
}

function markFallbackUsage(rec, userId, platform, append) {
  const db = readDB();
  const gate = usageLimits.checkFallback(db, 1);
  if (!gate.ok) throw new Error(gate.error);
  const est = usageLimits.estimateFallbackUsd(1);
  usageLimits.recordUsage(db, {
    type: "fallback_download",
    userId,
    platform: platform && platform.id,
    url: rec.url,
    downloadId: rec.id,
    apiCostUsdEstimate: est,
  });
  if (!db.downloads) db.downloads = [];
  const i = db.downloads.findIndex(d => d.id === rec.id);
  if (i >= 0) {
    db.downloads[i].fallbackUsed = true;
    db.downloads[i].apiCostUsdEstimate = est;
  }
  writeDB(db);
  rec.fallbackUsed = true;
  rec.apiCostUsdEstimate = est;
  if (append) append("• Fallback quota OK. Ước tính chi phí: $" + est + "\n");
}


// ── Chẩn đoán downloader cho frontend/admin ───────────────────────────────────
router.get("/diagnostics", (req, res) => {
  const diag = downloaderTools.status();
  res.json({
    success: true,
    ...diag,
    message: diag.ready ? "Downloader OK" : downloaderTools.missingToolsMessage(diag),
    fallback: downloaderTools.fallbackStatus()
  });
});

// ── Persistent background download queue ────────────────────────────────────
const activeDownloadWorkers = new Map();
const DOWNLOAD_WORKER_SCRIPT = path.join(PROJECT_ROOT, 'scripts', 'download-job-worker.js');
const DOWNLOAD_QUEUE_STATE_FILE = path.join(DATA_ROOT, 'download-queue-state.json');
const downloadQueue = [];
let downloadOwnerCursor = 0;
const downloadRecoveryPending = new Set();
function downloadConcurrency() {
  const n = Number(process.env.QTB_DOWNLOAD_WORKER_CONCURRENCY || 2);
  return Math.max(1, Math.min(8, Number.isFinite(n) ? Math.floor(n) : 2));
}
function effectiveDownloadConcurrency() { return resourceGovernor.adaptiveLimit(downloadConcurrency()).effective; }
function downloadPerUserConcurrency() { return resourceGovernor.perUserLimit('download', 1); }
function downloadTimeoutMs() { return resourceGovernor.timeoutMs('download', 60); }
function downloadQueueMax() {
  const n = Number(process.env.QTB_DOWNLOAD_QUEUE_MAX || 120);
  return Math.max(10, Math.min(2000, Number.isFinite(n) ? Math.floor(n) : 120));
}
function normalizePriority(value) {
  const v = String(value || 'normal').toLowerCase();
  return ['high','normal','low'].includes(v) ? v : 'normal';
}
function priorityWeight(value) { return ({high:2,normal:1,low:0})[normalizePriority(value)]; }
function pidAlive(pid) {
  const n = Number(pid || 0); if (!n) return false;
  try { process.kill(n, 0); return true; } catch (_) { return false; }
}
function killTree(pid) {
  const n = Number(pid || 0); if (!n) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(n), '/T', '/F'], { windowsHide:true });
    else { try { process.kill(-n, 'SIGTERM'); } catch (_) { process.kill(n, 'SIGTERM'); } }
  } catch (_) {}
}
function readDownloadQueueState() {
  try { return JSON.parse(fs.readFileSync(DOWNLOAD_QUEUE_STATE_FILE,'utf8')); } catch (_) { return {}; }
}
function persistDownloadQueueState() {
  try {
    fs.mkdirSync(path.dirname(DOWNLOAD_QUEUE_STATE_FILE), {recursive:true});
    const tmp = `${DOWNLOAD_QUEUE_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({order:downloadQueue.slice(),concurrency:downloadConcurrency(),updatedAt:new Date().toISOString()},null,2),'utf8');
    fs.renameSync(tmp, DOWNLOAD_QUEUE_STATE_FILE);
  } catch (_) {}
}
function downloadActiveCount() {
  let count = 0;
  const seen = new Set();
  for (const [jobId, child] of activeDownloadWorkers) {
    if (child && pidAlive(child.pid)) { count += 1; seen.add(jobId); }
  }
  const db = readDB();
  for (const row of (db.downloads || [])) {
    if (seen.has(row.id)) continue;
    if (row.status === 'running' && row.workerPid && pidAlive(row.workerPid)) count += 1;
  }
  return count;
}
function downloadActiveCountForUser(userId) {
  const uid = String(userId || '');
  if (!uid) return 0;
  const db = readDB();
  let count = 0;
  for (const row of (db.downloads || [])) {
    if (String(row.userId || '') !== uid) continue;
    if (row.status === 'running' && row.workerPid && pidAlive(row.workerPid)) count += 1;
  }
  return count;
}
function downloadCandidateIndex() {
  const eligible = [];
  const nowMs = Date.now();
  for (let i = 0; i < downloadQueue.length; i += 1) {
    const row = downloadRunner.getRecord(downloadQueue[i]);
    if (!row || row.status !== 'queued' || row.cancelRequested) continue;
    if (row.nextAttemptAt && new Date(row.nextAttemptAt).getTime() > nowMs) continue;
    if (downloadActiveCountForUser(row.userId) >= downloadPerUserConcurrency()) continue;
    eligible.push({ i, row });
  }
  if (!eligible.length) return -1;
  const bestWeight = Math.max(...eligible.map(x => priorityWeight(x.row.priority)));
  const best = eligible.filter(x => priorityWeight(x.row.priority) === bestWeight);
  const owners = [...new Set(best.map(x => String(x.row.userId || '__anonymous__')))];
  downloadOwnerCursor %= Math.max(1, owners.length);
  const owner = owners[downloadOwnerCursor] || owners[0];
  downloadOwnerCursor = (downloadOwnerCursor + 1) % Math.max(1, owners.length);
  return (best.find(x => String(x.row.userId || '__anonymous__') === owner) || best[0]).i;
}
function updateDownloadQueuePositions() {
  downloadQueue.forEach((id,index)=>downloadRunner.updateRecord(id,{queuePosition:index+1,priority:normalizePriority(downloadRunner.getRecord(id)?.priority),queuedAt:downloadRunner.getRecord(id)?.queuedAt||new Date().toISOString()}));
  persistDownloadQueueState();
}
function removeDownloadFromQueue(jobId) {
  const key=String(jobId||''); const idx=downloadQueue.indexOf(key); if(idx<0)return false;
  downloadQueue.splice(idx,1); downloadRunner.updateRecord(key,{queuePosition:null}); updateDownloadQueuePositions(); return true;
}
function downloadRetryPolicy() {
  return resourceGovernor.retryPolicy('download', { maxAttempts:3, baseDelayMs:3000, maxDelayMs:60000 });
}
function scheduleDownloadRecovery(jobId, reason='worker_exit') {
  const key=String(jobId||'');
  if(!key || downloadRecoveryPending.has(key)) return false;
  const row=downloadRunner.getRecord(key);
  if(!row || row.cancelRequested || ['done','failed','cancelled'].includes(String(row.status))) return false;
  downloadRecoveryPending.add(key);
  const policy=downloadRetryPolicy();
  const retryNo=Math.max(0,Number(row.autoRetryCount||0))+1;
  if(retryNo > Math.max(0,policy.maxAttempts-1)) {
    const message = reason === 'timeout' ? 'Tác vụ tải video bị timeout sau nhiều lần thử.' : 'Worker tải video dừng bất thường sau nhiều lần thử.';
    const refunded=row.refunded?{ok:true}:refundDownload(row.userId,row.chargeSourceId||row.id,Number(row.coinCost||0),message);
    downloadRunner.updateRecord(key,{status:'failed',phase:'failed',error:message,refunded:!!refunded.ok,workerPid:null,queuePosition:null,completedAt:new Date().toISOString(),timeoutAt:null,nextAttemptAt:null});
    downloadRecoveryPending.delete(key);
    return false;
  }
  const delay=resourceGovernor.retryDelayMs(retryNo,policy);
  const nextAttemptAt=new Date(Date.now()+delay).toISOString();
  downloadRunner.updateRecord(key,{status:'queued',phase:'retry_wait',workerPid:null,queuePosition:null,error:null,autoRetryCount:retryNo,lastRecoveryReason:reason,nextAttemptAt,timeoutAt:null,recoveredAt:new Date().toISOString()});
  const timer=setTimeout(()=>{
    downloadRecoveryPending.delete(key);
    const latest=downloadRunner.getRecord(key);
    if(!latest || latest.cancelRequested || ['done','failed','cancelled'].includes(String(latest.status))) return;
    try { downloadRunner.cleanRetryArtifacts(path.join(DOWNLOADS_DIR,key)); } catch (_) {}
    try { enqueueDownload(key,{recovered:true,priority:latest.priority||'normal'}); } catch (_) {}
    setImmediate(pumpDownloadQueue);
  },delay);
  timer.unref?.();
  return true;
}
function spawnDownloadWorker(jobId, { recovered=false } = {}) {
  const current = downloadRunner.getRecord(jobId);
  if (!current || !downloadRunner.recoverable({ ...current, status:'queued', cancelRequested:false })) return null;
  const existing = activeDownloadWorkers.get(jobId);
  if (existing && pidAlive(existing.pid)) return existing.pid;
  if (current.workerPid && pidAlive(current.workerPid)) return current.workerPid;
  const timeoutAt=new Date(Date.now()+downloadTimeoutMs()).toISOString();
  downloadRunner.updateRecord(jobId, { status:'queued', phase:recovered?'recovered':'queued', workerPid:null, queuePosition:null, cancelRequested:false, recoveredAt:recovered?new Date().toISOString():current.recoveredAt||null, nextAttemptAt:null, timeoutAt });
  const child = fork(DOWNLOAD_WORKER_SCRIPT, [jobId], { detached: process.platform !== 'win32', stdio: 'ignore', env: { ...process.env } });
  child.unref();
  activeDownloadWorkers.set(jobId, child);
  downloadRunner.updateRecord(jobId, { workerPid:child.pid, status:'running', phase:recovered?'recovering':'starting', startedAt:current.startedAt||new Date().toISOString(), queuePosition:null, timeoutAt, resourcePressure:resourceGovernor.snapshot().pressure });
  child.once('exit', () => {
    activeDownloadWorkers.delete(jobId);
    let row=downloadRunner.getRecord(jobId);
    if (row && row.workerPid === child.pid) row=downloadRunner.updateRecord(jobId,{workerPid:null});
    if(row && !row.cancelRequested && ['running','queued'].includes(String(row.status))) scheduleDownloadRecovery(jobId,'worker_exit');
    setImmediate(pumpDownloadQueue);
  });
  return child.pid;
}
function pumpDownloadQueue() {
  let changed=false;
  const limit=effectiveDownloadConcurrency();
  while (downloadActiveCount() < limit && downloadQueue.length) {
    const idx=downloadCandidateIndex();
    if(idx<0) break;
    const [jobId]=downloadQueue.splice(idx,1); changed=true;
    const row=downloadRunner.getRecord(jobId);
    if(!row || row.status!=='queued' || row.cancelRequested) continue;
    try { spawnDownloadWorker(jobId,{recovered:!!row.recoveredAt}); }
    catch(e){
      downloadRunner.updateRecord(jobId,{workerPid:null,queuePosition:null});
      scheduleDownloadRecovery(jobId,'spawn_error');
    }
  }
  if(changed) updateDownloadQueuePositions();
}
function enqueueDownload(jobId, { recovered=false, priority='normal' } = {}) {
  const row=downloadRunner.getRecord(jobId); if(!row)return {ok:false,error:'Không tìm thấy download job.'};
  if(row.workerPid && pidAlive(row.workerPid))return {ok:true,running:true,pid:row.workerPid,position:null};
  if(downloadQueue.includes(jobId))return {ok:true,queued:true,position:downloadQueue.indexOf(jobId)+1};
  if(downloadQueue.length>=downloadQueueMax())return {ok:false,error:'Hàng đợi tải video đang đầy. Vui lòng thử lại sau.'};
  const pr=normalizePriority(priority||row.priority); let insertAt=downloadQueue.length;
  for(let i=0;i<downloadQueue.length;i+=1){const other=downloadRunner.getRecord(downloadQueue[i]);if(priorityWeight(other?.priority)<priorityWeight(pr)){insertAt=i;break;}}
  downloadQueue.splice(insertAt,0,jobId);
  downloadRunner.updateRecord(jobId,{status:'queued',phase:row.phase==='retry_wait'?'retry_wait':(recovered?'recovered':'queued'),priority:pr,queuedAt:row.queuedAt||new Date().toISOString(),queuePosition:insertAt+1,workerPid:null,cancelRequested:false,recoveredAt:recovered?new Date().toISOString():row.recoveredAt||null});
  updateDownloadQueuePositions(); setImmediate(pumpDownloadQueue);
  return {ok:true,queued:true,position:downloadQueue.indexOf(jobId)+1,concurrency:downloadConcurrency(),effectiveConcurrency:effectiveDownloadConcurrency(),perUserConcurrency:downloadPerUserConcurrency()};
}
function recoverDownloadJobs() {
  const db = readDB(); const state=readDownloadQueueState(); const order=Array.isArray(state.order)?state.order:[];
  const rows=(db.downloads||[]).filter(row=>downloadRunner.recoverable(row));
  const byId=new Map(rows.map(r=>[r.id,r]));
  const ids=[...order.filter(id=>byId.has(id)),...rows.map(r=>r.id).filter(id=>!order.includes(id))];
  for(const id of ids){const row=byId.get(id);if(!row)continue;if(row.workerPid&&pidAlive(row.workerPid))continue;try{enqueueDownload(id,{recovered:true,priority:row.priority||'normal'});}catch(_){}}
  setImmediate(pumpDownloadQueue);
}
function monitorDownloadWorkers() {
  const nowMs=Date.now();
  for(const [jobId,child] of activeDownloadWorkers) {
    const row=downloadRunner.getRecord(jobId);
    if(!row) continue;
    const deadline=row.timeoutAt?new Date(row.timeoutAt).getTime():0;
    if(deadline>0 && nowMs>=deadline && !downloadRecoveryPending.has(jobId)) {
      killTree(child&&child.pid||row.workerPid);
      activeDownloadWorkers.delete(jobId);
      scheduleDownloadRecovery(jobId,'timeout');
    }
  }
  pumpDownloadQueue();
}
setTimeout(recoverDownloadJobs, 600).unref?.();
const downloadMonitor=setInterval(monitorDownloadWorkers,Math.max(1000,Number(process.env.QTB_RESOURCE_POLL_MS||5000)));
downloadMonitor.unref?.();

// ── Bắt đầu tải ───────────────────────────────────────────────────────────────
router.post("/", async (req, res) => {
  const userId = resolveUserId(req, req.body.userId);
  const { url, cookies } = req.body;
  let max = parseInt(req.body.max, 10);
  const quality = String(req.body.quality || "best");
  const aspect = String(req.body.aspect || "original");
  const vietsub = asBool(req.body.vietsub);
  const burnSub = asBool(req.body.burnSub);
  const wmOn = asBool(req.body.watermark);
  const wmBoxes = safeWatermarkBoxes(req.body.wmBoxes);
  const ttsOn = asBool(req.body.tts);
  const customSrtOn = asBool(req.body.srt) || !!String(req.body.srtContent || "").trim();
  const wmCorner = req.body.wmCorner || "br";
  const wmX = parseInt(req.body.wmX, 10) || null, wmY = parseInt(req.body.wmY, 10) || null;
  const wmW = parseInt(req.body.wmW, 10) || null, wmH = parseInt(req.body.wmH, 10) || null;
  const wmMode = req.body.wmMode === "blur" ? "blur" : "cover";
  const aspectBg = req.body.aspectBg === "blur" ? "blur" : "black";
  const resizeBg = req.body.resizeBg === "blur" ? "blur" : "black";
  const bgBlurStrength = ["soft","medium","strong"].includes(req.body.bgBlurStrength) ? req.body.bgBlurStrength : "medium";
  const bgBlurZoom = req.body.bgBlurZoom !== "0";
  const resizeOn = asBool(req.body.resize);
  const resizeW = parseInt(req.body.resizeW, 10) || 0, resizeH = parseInt(req.body.resizeH, 10) || 0;
  const keepAR = req.body.keepAR !== "0", flipH = asBool(req.body.flipH), rotate = Number(req.body.rotate) || 0;
  const trimStart = parseFloat(req.body.trimStart) || 0;
  const trimEnd = req.body.trimEnd ? parseFloat(req.body.trimEnd) : null;
  const subStyle = { fontName:req.body.subFont, color:req.body.subColor, fontSize:req.body.subSize };
  const srcLang = req.body.srcLang || "auto";

  if (!userId) return res.status(401).json({ success:false, error:"Vui lòng đăng nhập." });
  if (ttsOn || customSrtOn) return res.status(400).json({ success:false, error:"Chế độ dán link chưa hỗ trợ Giọng đọc AI hoặc file SRT riêng. Hãy tải video về rồi chuyển sang tab Upload video." });
  if (!url || !/^https?:\/\//i.test(url)) return res.status(400).json({ success:false, error:"Link không hợp lệ (cần http/https)." });
  if (!Number.isFinite(trimStart) || trimStart < 0 || (trimEnd !== null && (!Number.isFinite(trimEnd) || trimEnd <= trimStart))) return res.status(400).json({ success:false, error:"Khoảng cắt không hợp lệ. Thời điểm kết thúc phải lớn hơn thời điểm bắt đầu." });
  if (trimEnd !== null && trimEnd - trimStart < 0.8) return res.status(400).json({ success:false, error:"Đoạn cắt cần dài ít nhất 0,8 giây." });

  let parsedUrl; try { parsedUrl = new URL(url); } catch (_) { return res.status(400).json({ success:false, error:"Link không hợp lệ." }); }
  const isLocal = /localhost|127\.0\.0\.1/.test(parsedUrl.hostname);
  const diag = !isLocal ? downloaderTools.status() : null, fallback = downloaderTools.fallbackStatus();
  if (!isLocal && diag && !diag.ready && !fallback.configured) return res.status(500).json({ success:false, error:downloaderTools.missingToolsMessage(diag), diagnostic:{...diag,fallback} });
  if (!Number.isFinite(max) || max < 1) max=1; if (max>50) max=50;

  const db=readDB(); const limitGate=safetyLimits.checkDownloadStart(db,userId,max);
  if (!limitGate.ok) return res.status(429).json({ success:false, error:limitGate.error, limits:safetyLimits.limits() });
  const jobId='dl_'+crypto.randomBytes(6).toString('hex'), user=getUser(db,userId);
  const watermarkCount=wmOn?Math.max(1,wmBoxes.length):0;
  const cost=servicePricing.downloadQuote({quality,count:max,aspect,vietsub,resize:resizeOn,watermarkCount,durationSeconds:trimEnd!==null?Math.max(0,trimEnd-trimStart):0}).coins;
  const chargeSourceId=jobId;
  const charged=coinLedger.chargeCoin(db,{userId,amount:cost,feature:'download',type:'charge',sourceId:chargeSourceId,title:'Tải video',note:url,meta:{quality,max,aspect,watermarkCount,trimStart,trimEnd}});
  if(!charged.ok) return res.status(402).json({success:false,error:charged.error||'Không đủ Coin.'});
  writeDB(db);

  const outDir=path.join(DOWNLOADS_DIR,jobId); fs.mkdirSync(outDir,{recursive:true});
  if(cookies&&typeof cookies==='string'&&cookies.trim().length>10) fs.writeFileSync(path.join(outDir,'cookies.txt'),cookies,'utf8');
  const request={url,max,quality,aspect,vietsub,burnSub,wmOn,wmBoxes,wmCorner,wmX,wmY,wmW,wmH,wmMode,aspectBg,resizeBg,bgBlurStrength,bgBlurZoom,resizeOn,resizeW,resizeH,keepAR,flipH,rotate,trimStart,trimEnd,subStyle,srcLang};
  const rec={id:jobId,userId,userName:user&&user.name||'',userEmail:user&&user.email||'',title:'Tải video',url,max,quality,aspect,vietsub,burnSub,trimStart,trimEnd,coinCost:cost,chargeSourceId,status:'queued',phase:'queued',progress:0,files:[],outputUrl:null,error:null,refunded:false,retryCount:0,autoRetryCount:0,runnerVersion:1,request,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
  persist(rec);
  const queued=enqueueDownload(jobId,{priority:'normal'});
  if(!queued.ok){const refunded=refundDownload(userId,chargeSourceId,cost,queued.error);downloadRunner.updateRecord(jobId,{status:'failed',error:queued.error,refunded:!!refunded.ok,completedAt:new Date().toISOString()});return res.status(503).json({success:false,error:queued.error});}
  res.status(202).json({success:true,jobId,status:'queued',queuePosition:queued.position,coinCost:cost,newBalance:charged.newBalance,pollUrl:`/api/download/${jobId}`,background:true});
});

router.post('/:jobId/cancel', (req,res)=>{
  const row=downloadRunner.getRecord(req.params.jobId); if(!row)return res.status(404).json({success:false,error:'Không tìm thấy phiên tải.'});
  if(!canAccessUser(req,row.userId))return res.status(403).json({success:false,error:'Không có quyền hủy phiên tải này.'});
  if(['done','failed','cancelled'].includes(String(row.status)))return res.json({success:true,download:row});
  removeDownloadFromQueue(row.id);
  downloadRecoveryPending.delete(row.id);
  downloadRunner.updateRecord(row.id,{status:'cancelled',phase:'cancelled',cancelRequested:true,cancelledAt:new Date().toISOString(),completedAt:new Date().toISOString(),queuePosition:null,nextAttemptAt:null,timeoutAt:null});
  const child=activeDownloadWorkers.get(row.id); killTree(child&&child.pid||row.workerPid); activeDownloadWorkers.delete(row.id);
  const refunded=row.refunded?{ok:true}:refundDownload(row.userId,row.chargeSourceId||row.id,Number(row.coinCost||0),'Người dùng hủy tác vụ tải video.');
  const updated=downloadRunner.updateRecord(row.id,{refunded:!!refunded.ok,workerPid:null});
  res.json({success:true,download:updated});
});

router.post('/:jobId/retry', (req,res)=>{
  const row=downloadRunner.getRecord(req.params.jobId); if(!row)return res.status(404).json({success:false,error:'Không tìm thấy phiên tải.'});
  if(!canAccessUser(req,row.userId))return res.status(403).json({success:false,error:'Không có quyền thử lại phiên tải này.'});
  if(!['failed','cancelled'].includes(String(row.status)))return res.status(409).json({success:false,error:'Chỉ có thể thử lại job lỗi hoặc đã hủy.'});
  if(!row.request||row.runnerVersion<1)return res.status(409).json({success:false,error:'Job cũ chưa lưu đủ cấu hình để retry. Hãy tạo lại từ trang Tải Video.'});
  const retryCount=Math.max(0,Number(row.retryCount||0))+1;
  let sourceId=row.chargeSourceId||row.id, charged={ok:true,applied:false,newBalance:null}, recharged=false;
  if(row.refunded){
    sourceId=`${row.id}:retry:${retryCount}`;
    const db=readDB(); charged=coinLedger.chargeCoin(db,{userId:row.userId,amount:Number(row.coinCost||0),feature:'download',type:'charge',sourceId,title:'Thử lại tải video',note:row.url,meta:{retryCount}});
    if(!charged.ok)return res.status(402).json({success:false,error:charged.error||'Không đủ Coin để thử lại.'});
    writeDB(db); recharged=!!charged.applied;
  }
  downloadRunner.cleanRetryArtifacts(path.join(DOWNLOADS_DIR,row.id));
  downloadRunner.updateRecord(row.id,{status:'queued',phase:'queued',progress:0,error:null,files:[],outputUrl:null,refunded:false,cancelRequested:false,cancelledAt:null,completedAt:null,workerPid:null,retryCount,autoRetryCount:0,nextAttemptAt:null,timeoutAt:null,lastRecoveryReason:null,chargeSourceId:sourceId,lastRetryAt:new Date().toISOString(),retryReusedCharge:!row.refunded});
  const queued=enqueueDownload(row.id,{priority:row.priority||'normal'});if(!queued.ok){const refunded=refundDownload(row.userId,sourceId,Number(row.coinCost||0),queued.error);downloadRunner.updateRecord(row.id,{status:'failed',error:queued.error,refunded:!!refunded.ok,completedAt:new Date().toISOString()});return res.status(503).json({success:false,error:queued.error})}
  res.status(202).json({success:true,jobId:row.id,status:'queued',queuePosition:queued.position,retryCount,recharged,newBalance:charged.newBalance});
});

function failJob(job, user, cost, msg, res, jobId) {
  const friendly = downloaderTools.explainDownloadError(msg, job.url) || friendlyError(msg);
  job.status = "failed"; job.error = friendly; job.log += "\n❌ " + friendly + "\n";
  const refunded = refundDownload(job.userId, job.id, cost, friendly);
  job.refunded = refunded.ok;
  job.completedAt = new Date().toISOString();
  persist({ ...job, log: undefined });
  if (res) return res.json({ success: true, jobId, warning: friendly });
}

// ── Trạng thái live ─────────────────────────────────────────────────────────────
// Lịch sử download của 1 user (cho queue panel)
router.get("/user/:userId", (req, res) => {
  if (!canAccessUser(req, req.params.userId)) return res.status(403).json({ success: false, error: "Không có quyền xem lịch sử này." });
  const db = readDB();
  const list = (db.downloads || []).filter(v => v.userId === req.params.userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 30);
  res.json({ success: true, downloads: list });
});

router.get("/admin/all", (req, res) => {
  const principal = staffAccess.principal(req);
  if (!principal) return res.status(401).json({ success: false, error: "Unauthorized" });
  if (principal.role !== "admin") return res.status(403).json({ success: false, error: "Admin role required" });
  const db = readDB();
  const list = (db.downloads || []).slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ success: true, downloads: list });
});

router.get("/queue/summary", (req, res) => {
  const userId = req.user?.userId || (process.env.NODE_ENV !== "production" ? String(req.query.userId || "demo_user") : "");
  if (!userId) return res.status(401).json({success:false,error:"Bạn cần đăng nhập."});
  const resource=resourceGovernor.adaptiveLimit(downloadConcurrency());
  res.json({success:true,queue:{active:downloadActiveCount(),queued:downloadQueue.length,concurrency:downloadConcurrency(),effectiveConcurrency:resource.effective,perUserConcurrency:downloadPerUserConcurrency(),maxQueue:downloadQueueMax(),resource}});
});

router.get("/:jobId", (req, res) => {
  const saved = downloadRunner.getRecord(req.params.jobId);
  if (!saved) return res.status(404).json({ success: false, error: "Không tìm thấy phiên tải." });
  if (!canAccessUser(req, saved.userId)) return res.status(403).json({ success: false, error: "Không có quyền xem phiên tải này." });
  res.json({ success: true, download: saved, status: saved.status, progress: Number(saved.progress || 0), phase: saved.phase || null, queuePosition:saved.queuePosition||null, priority:saved.priority||'normal', log: saved.log || "", files: saved.files || [], outputUrl: saved.outputUrl || null, error: saved.error || null, retryCount: Number(saved.retryCount || 0), autoRetryCount:Number(saved.autoRetryCount||0), nextAttemptAt:saved.nextAttemptAt||null, timeoutAt:saved.timeoutAt||null, lastRecoveryReason:saved.lastRecoveryReason||null, resourcePressure:saved.resourcePressure||null, recovered: !!saved.recoveredAt });
});

module.exports = router;
