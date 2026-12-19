/**
 * vietsub.js — upload video rồi xử lý phụ đề, watermark, resize và giọng đọc AI.
 * Production: charge/refund idempotent, lưu job trước khi chạy, khôi phục sau restart,
 * hỗ trợ SRT người dùng và TTS OpenAI thật.
 */
const express = require("express");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const { spawnSync } = require("child_process");
const { readDB, writeDB, getUser } = require("../data/db");
const adminSessions = require("./admin-sessions");
const subtitle = require("../services/subtitle");
const videoFx = require("../services/video-fx");
const ttsService = require("../services/tts");
const { friendlyError } = require("../services/friendly-error");
const { PROJECT_ROOT, DOWNLOADS_DIR } = require("../storage");
const privateMedia = require("../services/private-media-access");
const { allowedFile, validateUploadedFile } = require("../services/upload-security");
const coinLedger = require("../services/coin-ledger");
const servicePricing = require("../services/service-pricing");
const safetyLimits = require("../services/safety-limits");
const background = require("../services/vietsub-background");
const requestIdempotency = require("../services/vietsub-idempotency");

const router = express.Router();
function resolveUserId(req, requested) {
  if (req.user && req.user.userId) return req.user.userId;
  return process.env.NODE_ENV === "production" ? null : requested;
}
function canAccessUser(req, userId) {
  return process.env.NODE_ENV !== "production" || !!(req.user && req.user.userId === userId);
}
function resolveBin(envVar, names, fallback) {
  const ev = (process.env[envVar] || "").trim();
  if (ev) return ev;
  for (const name of names) {
    const candidate = path.join(PROJECT_ROOT, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return fallback;
}
const FFMPEG = resolveBin("FFMPEG_PATH", ["ffmpeg.exe", "ffmpeg"], "ffmpeg");
const FFPROBE = resolveBin("FFPROBE_PATH", ["ffprobe.exe", "ffprobe"], "ffprobe");
fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });

// Giá Vietsub lấy từ service-pricing để bám chi phí STT + dịch thật.

function asBool(value) {
  if (typeof value === "boolean") return value;
  return ["1", "true", "yes", "on"].includes(String(value || "").toLowerCase());
}
function safeBoxes(raw) {
  if (!raw) return [];
  try {
    const value = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(value)) return [];
    return value.slice(0, 3).map((box) => ({
      corner: ["br", "bl", "tr", "tl", "moving", "scatter", "custom"].includes(box && box.corner) ? box.corner : "custom",
      wmX: Number.isFinite(Number(box && box.wmX)) ? Math.max(0, Math.round(Number(box.wmX))) : null,
      wmY: Number.isFinite(Number(box && box.wmY)) ? Math.max(0, Math.round(Number(box.wmY))) : null,
      wmW: Number.isFinite(Number(box && box.wmW)) ? Math.max(10, Math.round(Number(box.wmW))) : null,
      wmH: Number.isFinite(Number(box && box.wmH)) ? Math.max(6, Math.round(Number(box.wmH))) : null,
    }));
  } catch (_) {
    return [];
  }
}
function persist(rec) {
  const db = readDB();
  if (!Array.isArray(db.vietsubs)) db.vietsubs = [];
  const index = db.vietsubs.findIndex((item) => item.id === rec.id);
  if (index >= 0) db.vietsubs[index] = rec;
  else db.vietsubs.push(rec);
  writeDB(db);
}
function refundJob(userId, jobId, amount, note) {
  const db = readDB();
  const result = coinLedger.refundCoin(db, {
    userId, amount, feature: "vietsub", type: "refund", sourceId: jobId,
    title: "Hoàn Coin Vietsub lỗi", note
  });
  if (result.ok) writeDB(db);
  return result;
}
function probeDurationSec(file) {
  try {
    const r = spawnSync(FFPROBE, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { windowsHide: true, encoding: "utf-8" });
    const duration = parseFloat((r.stdout || "").trim());
    return Number.isFinite(duration) ? duration : 0;
  } catch (_) { return 0; }
}
function probeResolution(file) {
  try {
    const r = spawnSync(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=s=x:p=0", file], { windowsHide: true, encoding: "utf-8" });
    return (r.stdout || "").trim().replace("\n", "");
  } catch (_) { return ""; }
}
function hasAudio(file) {
  try {
    const r = spawnSync(FFPROBE, ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0", file], { windowsHide: true, encoding: "utf-8" });
    return r.status === 0 && !!(r.stdout || "").trim();
  } catch (_) { return false; }
}
function listOutputs(dir) {
  try {
    return fs.readdirSync(dir)
      .filter((name) => name === "output.mp4" || /^(?:tiktok|shorts|video)-part-\d{3}\.mp4$/i.test(name) || /\.srt$/i.test(name))
      .sort((a, b) => a.localeCompare(b, "vi", { numeric: true }))
      .map((name) => ({ name, url: "/downloads/" + path.basename(dir) + "/" + encodeURIComponent(name) }));
  } catch (_) { return []; }
}
function resolveInternalVideoSource(rawUrl, req) {
  try {
    const pathname = decodeURIComponent(new URL(String(rawUrl || ""), "http://localhost").pathname);
    if (!pathname.startsWith("/downloads/")) return null;
    if (process.env.NODE_ENV === "production" && !privateMedia.accessForUrl(req, pathname)) return null;
    const relative = pathname.slice("/downloads/".length);
    const full = path.resolve(DOWNLOADS_DIR, relative);
    const root = path.resolve(DOWNLOADS_DIR) + path.sep;
    if (!full.startsWith(root) || !fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
    if (!/\.(mp4|mov|mkv|webm|avi)$/i.test(full)) return null;
    return full;
  } catch (_) { return null; }
}
function splitProcessedVideo(inputPath, dir, seconds, platform) {
  const safePlatform = platform === "shorts" ? "shorts" : platform === "tiktok" ? "tiktok" : "video";
  const segmentSeconds = Math.min(600, Math.max(15, Math.round(Number(seconds) || (safePlatform === "shorts" ? 180 : 60))));
  const pattern = path.join(dir, `${safePlatform}-part-%03d.mp4`);
  const args = [
    "-y", "-i", inputPath,
    "-map", "0:v:0", "-map", "0:a?",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
    "-sc_threshold", "0",
    "-c:a", "aac", "-b:a", "160k",
    "-force_key_frames", `expr:gte(t,n_forced*${segmentSeconds})`,
    "-f", "segment", "-segment_time", String(segmentSeconds),
    "-segment_time_delta", "0.05",
    "-segment_start_number", "1", "-reset_timestamps", "1",
    "-segment_format", "mp4", pattern
  ];
  const result = spawnSync(FFMPEG, args, { windowsHide: true });
  const files = fs.readdirSync(dir).filter((name) => new RegExp(`^${safePlatform}-part-\\d{3}\\.mp4$`, "i").test(name)).sort();
  if (result.status !== 0 || !files.length) throw new Error("Tự chia video thành các phần thất bại. Kiểm tra ffmpeg và dung lượng trống.");
  return { files, segmentSeconds, platform: safePlatform };
}
function buildResizeSpec(width, height, keepAR, bgMode, blurStrength = "medium", blurZoom = true) {
  const w = parseInt(width, 10) || 0;
  const h = parseInt(height, 10) || 0;
  const mode = bgMode === "blur" ? "blur" : "black";
  const blurMap = {
    soft: { blur: "22:8", dark: -0.06, contrast: 1.03, saturation: 0.98 },
    medium: { blur: "32:10", dark: -0.10, contrast: 1.05, saturation: 0.96 },
    strong: { blur: "40:14", dark: -0.14, contrast: 1.07, saturation: 0.94 }
  };
  const cfg = blurMap[blurStrength] || blurMap.medium;
  if (!w && !h) return null;
  if (keepAR && w && h) {
    if (mode === "blur") {
      const zoom = blurZoom ? 1.08 : 1;
      const bgW = Math.max(w, Math.round(w * zoom));
      const bgH = Math.max(h, Math.round(h * zoom));
      return { kind: "complex", filter: `[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=${cfg.blur},eq=brightness=${cfg.dark}:contrast=${cfg.contrast}:saturation=${cfg.saturation}[bg];[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]` };
    }
    return { kind: "vf", filter: `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1` };
  }
  if (w && h) return { kind: "vf", filter: `scale=${w}:${h},setsar=1` };
  if (w) return { kind: "vf", filter: `scale=${w}:-2,setsar=1` };
  return { kind: "vf", filter: `scale=-2:${h},setsar=1` };
}
function normalizeSubtitleText(text) {
  let input = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!/^WEBVTT/i.test(input)) return input;
  input = input.replace(/^WEBVTT[^\n]*\n+/i, "");
  const blocks = input.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  let index = 0;
  const out = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).filter(Boolean);
    const timeIndex = lines.findIndex((line) => /-->/.test(line));
    if (timeIndex < 0) continue;
    index += 1;
    const timing = lines[timeIndex].replace(/(\d{2}:\d{2}:\d{2})\.(\d{3})/g, "$1,$2");
    out.push(index + "\n" + timing + "\n" + lines.slice(timeIndex + 1).join("\n"));
  }
  return out.join("\n\n") + "\n";
}
function subtitleToPlainText(text) {
  return String(text || "")
    .replace(/^WEBVTT[^\n]*$/gim, "")
    .replace(/^\s*\d+\s*$/gm, "")
    .replace(/^.*-->.*$/gm, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\{\\[^}]+\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function replaceCurrent(current, next, protectedPath) {
  if (!next || !fs.existsSync(next)) throw new Error("Không tạo được file video trung gian.");
  if (current !== protectedPath && current !== next) {
    try { fs.unlinkSync(current); } catch (_) {}
  }
  return next;
}
function mixNarration(videoPath, audioPath, mode, dir) {
  const out = path.join(dir, "narrated.mp4");
  let args;
  if (!hasAudio(videoPath) || mode === "mute") {
    args = ["-y", "-i", videoPath, "-i", audioPath, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", out];
  } else {
    const originalVolume = mode === "lower" ? 0.22 : 0.62;
    args = ["-y", "-i", videoPath, "-i", audioPath, "-filter_complex", `[0:a]volume=${originalVolume}[original];[1:a]volume=1.0[narration];[original][narration]amix=inputs=2:duration=longest:dropout_transition=2[mix]`, "-map", "0:v:0", "-map", "[mix]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", out];
  }
  const r = spawnSync(FFMPEG, args, { windowsHide: true });
  if (r.status !== 0 || !fs.existsSync(out)) throw new Error("Ghép giọng đọc AI vào video thất bại. Kiểm tra ffmpeg.");
  return out;
}

function initVietsubJob(req, res, next) {
  const jobId = "vs_" + crypto.randomBytes(6).toString("hex");
  req._jobId = jobId;
  req._jobDir = path.join(DOWNLOADS_DIR, jobId);
  fs.mkdirSync(req._jobDir, { recursive: true });
  next();
}
const maxUploadMb = safetyLimits.limits().maxUploadFileMb;
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, req._jobDir),
    filename: (req, file, cb) => {
      const ext = (path.extname(file.originalname) || (file.fieldname === "backgroundImage" ? ".jpg" : ".mp4")).toLowerCase();
      if (file.fieldname === "backgroundImage") {
        cb(null, "background" + (/\.(png|jpe?g|webp|bmp)$/i.test(ext) ? ext : ".jpg"));
        return;
      }
      cb(null, "input" + (/\.(mp4|mov|mkv|webm|avi)$/i.test(ext) ? ext : ".mp4"));
    }
  }),
  limits: maxUploadMb > 0 ? { fileSize: maxUploadMb * 1024 * 1024, files: 2 } : { files: 2 },
  fileFilter(req, file, cb) {
    const kinds = file.fieldname === "backgroundImage" ? ["image"] : ["video"];
    if (allowedFile(file, kinds)) return cb(null, true);
    cb(new Error(file.fieldname === "backgroundImage" ? "Ảnh nền không đúng định dạng." : "Video chỉ nhận file video."));
  }
});

router.post("/", initVietsubJob, upload.fields([{ name: "video", maxCount: 1 }, { name: "backgroundImage", maxCount: 1 }]), async (req, res) => {
  req.file = Array.isArray(req.files?.video) && req.files.video[0] ? req.files.video[0] : null;
  const backgroundImageFile = Array.isArray(req.files?.backgroundImage) && req.files.backgroundImage[0] ? req.files.backgroundImage[0] : null;
  const userId = resolveUserId(req, req.body.userId);
  const jobId = req._jobId;
  const dir = jobId ? path.join(DOWNLOADS_DIR, jobId) : null;
  const cleanup = () => { try { if (dir) fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} };
  if ((req.file && !validateUploadedFile(req.file, ["video"])) || (backgroundImageFile && !validateUploadedFile(backgroundImageFile, ["image"]))) {
    cleanup();
    return res.status(400).json({ success: false, error: "File tải lên không khớp định dạng thực tế." });
  }
  if (!userId) { cleanup(); return res.status(401).json({ success: false, error: "Vui lòng đăng nhập." }); }

  // Video từ trang Tải được chuyển nội bộ trên server, không bắt trình duyệt tải xuống rồi upload lại.
  if (!req.file && req.body.sourceVideoUrl) {
    const sourcePath = resolveInternalVideoSource(req.body.sourceVideoUrl, req);
    if (!sourcePath) { cleanup(); return res.status(400).json({ success: false, error: "Video từ trang Tải không còn tồn tại hoặc đường dẫn không hợp lệ." }); }
    const ext = (path.extname(sourcePath) || ".mp4").toLowerCase();
    const targetPath = path.join(dir, "input" + ext);
    try { fs.linkSync(sourcePath, targetPath); }
    catch (_) { fs.copyFileSync(sourcePath, targetPath); }
    const stat = fs.statSync(targetPath);
    req.file = { path: targetPath, size: stat.size, originalname: path.basename(sourcePath) };
  }
  if (!req.file) { cleanup(); return res.status(400).json({ success: false, error: "Chưa chọn file video." }); }

  const doVietsub = asBool(req.body.vietsub);
  const dstLang = String(req.body.dstLang || "vi").toLowerCase();
  const customSrtOn = asBool(req.body.srt);
  const customSrt = normalizeSubtitleText(req.body.srtContent || "");
  const ttsOn = asBool(req.body.tts);
  const wmOn = asBool(req.body.watermark);
  const wmBoxes = safeBoxes(req.body.wmBoxes);
  const resizeOn = asBool(req.body.resize);
  const trimStart = Number(req.body.trimStart);
  const trimEnd = Number(req.body.trimEnd);
  const hasTrim = Number.isFinite(trimStart) && trimStart >= 0 && Number.isFinite(trimEnd) && trimEnd > trimStart;
  const flipH = asBool(req.body.flipH);
  const rotate = Number(req.body.rotate) || 0;
  const requestedSplit = asBool(req.body.autoSplit);
  const splitPlatform = ["tiktok", "shorts", "custom"].includes(req.body.splitPlatform) ? req.body.splitPlatform : "tiktok";
  const splitMode = req.body.splitMode === "parts" ? "parts" : "duration";
  const requestedSplitParts = Number(req.body.splitParts);
  const splitParts = Number.isFinite(requestedSplitParts) ? Math.min(300, Math.max(2, Math.round(requestedSplitParts))) : 0;
  const requestedSplitSeconds = Number(req.body.splitSeconds);
  const hasRequestedSplitSeconds = Number.isFinite(requestedSplitSeconds) && requestedSplitSeconds > 0;
  const supportedDstLangs = ["vi", "en", "zh", "ko", "ja", "th"];

  const aiVietsubReady = !!String(process.env.OPENAI_API_KEY || '').trim();
  const maintenanceMessage = 'Tính năng đang trong quá trình sửa chữa và nâng cấp. Quý khách vui lòng chờ trong thời gian tới. Cảm ơn quý khách!';
  if (doVietsub && !aiVietsubReady) { cleanup(); return res.status(503).json({ success: false, maintenance: true, error: maintenanceMessage }); }
  if (doVietsub && !supportedDstLangs.includes(dstLang)) { cleanup(); return res.status(400).json({ success: false, error: "Ngôn ngữ phụ đề đầu ra chưa được hỗ trợ." }); }
  if (doVietsub && customSrtOn) { cleanup(); return res.status(400).json({ success: false, error: "Chỉ chọn một: Phụ đề AI hoặc gắn file SRT." }); }
  if (customSrtOn && !customSrt) { cleanup(); return res.status(400).json({ success: false, error: "Bạn đã bật SRT nhưng chưa chọn file phụ đề." }); }
  if (customSrtOn && !/\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(customSrt)) {
    cleanup(); return res.status(400).json({ success: false, error: "File phụ đề không đúng định dạng SRT/VTT hoặc không có mốc thời gian hợp lệ." });
  }
  if (ttsOn && !ttsService.isVoiceConfigured(req.body.ttsVoice || 'vi-female-north')) { cleanup(); return res.status(503).json({ success: false, maintenance: true, error: maintenanceMessage }); }
  const videoPath = req.file.path;
  const durationSec = probeDurationSec(videoPath);
  const resolution = probeResolution(videoPath);
  const sizeMB = +(req.file.size / (1024 * 1024)).toFixed(1);
  const uploadGate = safetyLimits.checkUploadedVideo({ sizeMB, durationSec });
  if (!uploadGate.ok) { cleanup(); return res.status(413).json({ success: false, error: uploadGate.error, limits: safetyLimits.limits() }); }

  const autoDetectedLong = durationSec >= 3600;
  const splitOn = requestedSplit || autoDetectedLong;
  const presetSeconds = splitPlatform === "shorts" ? 180 : 60;
  const effectiveSplitMode = autoDetectedLong && splitMode !== "parts" ? "parts" : splitMode;
  const defaultParts = Math.max(2, Math.ceil((durationSec || presetSeconds * 2) / presetSeconds));
  const finalSplitParts = effectiveSplitMode === "parts" ? (splitParts || defaultParts) : 0;
  const calculatedPartSeconds = finalSplitParts > 0 && durationSec > 0 ? Math.ceil(durationSec / finalSplitParts) : 0;
  const splitSeconds = effectiveSplitMode === "parts"
    ? Math.max(1, calculatedPartSeconds)
    : Math.min(600, Math.max(15, Math.round(hasRequestedSplitSeconds ? requestedSplitSeconds : presetSeconds)));
  if (!doVietsub && !customSrtOn && !ttsOn && !wmOn && !resizeOn && !hasTrim && !flipH && !rotate && !splitOn) {
    cleanup(); return res.status(400).json({ success: false, error: "Chưa chọn thao tác xử lý video nào." });
  }

  let cost = 3;
  if (doVietsub) cost += servicePricing.vietsubQuote(durationSec).coins;
  if (customSrtOn) cost += 2;
  if (wmOn) cost += Math.max(1, wmBoxes.length) * 2;
  if (resizeOn) cost += 1;
  if (ttsOn) {
    const voiceCost = ttsService.calcCost(Math.max(1000, Math.ceil(Math.max(1, durationSec) / 60) * 1000), req.body.ttsVoice || 'vi-female-north');
    if (req.body.acceptedTtsCoins !== undefined && String(req.body.acceptedTtsCoins) !== String(voiceCost)) { cleanup(); return res.status(409).json({success:false,error:'Giá giọng đọc thay đổi theo thời lượng thực tế. Vui lòng kiểm tra và thử lại.'}); }
    cost += voiceCost;
  }

  // v10.24: fingerprint nhẹ (đầu/cuối file + cấu hình) để request retry/double-click
  // trả lại job cũ thay vì tạo job mới và trừ Coin thêm lần nữa.
  const requestFingerprint = requestIdempotency.buildFingerprint({
    userId, filePath:req.file.path, backgroundPath:backgroundImageFile?.path || null, body:req.body
  });
  const duplicateDb = readDB();
  const duplicate = requestIdempotency.findReusable(duplicateDb, userId, requestFingerprint);
  if (duplicate) {
    const live = background.readStatus(duplicate.id) || {};
    const duplicateStatus = live.status || duplicate.status;
    if (["queued","running","processing","done"].includes(String(duplicateStatus || ""))) {
      const existingUser = getUser(duplicateDb, userId, req.user ? { name:req.user.name, email:req.user.email, avatar:req.user.avatar } : undefined);
      cleanup();
      return res.status(200).json({
        success:true, jobId:duplicate.id, duplicate:true, reused:true, status:duplicateStatus,
        coinCost:Number(duplicate.coinCost || cost), durationSec:Number(duplicate.durationSec || durationSec),
        splitOn:!!duplicate.splitOn, splitMode:duplicate.splitMode || effectiveSplitMode,
        splitParts:Number(duplicate.splitParts || finalSplitParts || 0), splitSeconds:Number(duplicate.splitSeconds || splitSeconds || 0),
        splitPlatform:duplicate.splitPlatform || splitPlatform, background:true, newBalance:Number(existingUser.balance || 0)
      });
    }
  }

  const db = readDB();
  const profile = req.user ? { name: req.user.name, email: req.user.email, avatar: req.user.avatar } : undefined;
  const user = getUser(db, userId, profile);
  const charged = coinLedger.chargeCoin(db, {
    userId, amount: cost, feature: "vietsub", type: "charge", sourceId: jobId,
    title: "Vietsub / xử lý video", note: req.file.originalname || "Video upload",
    meta: { durationSec, resolution, sizeMB, doVietsub, dstLang, customSrtOn, wmBoxes: wmOn ? Math.max(1, wmBoxes.length) : 0, resizeOn, ttsOn, splitOn, splitMode: effectiveSplitMode, splitParts: finalSplitParts, splitSeconds, splitPlatform }
  });
  if (!charged.ok) { cleanup(); return res.status(402).json({ success: false, error: charged.error || `Không đủ xu (cần ${cost} xu).` }); }
  writeDB(db);

  const rec = {
    id: jobId, userId, userName: user.name, userEmail: user.email,
    originalName: req.file.originalname, durationSec, resolution, sizeMB,
    dstLang, splitOn, splitMode: effectiveSplitMode, splitParts: finalSplitParts, splitSeconds, splitPlatform,
    coinCost: cost, status: "queued", files: [], error: null, refunded: false,
    requestFingerprint, processingSec: 0, background: true,
    createdAt: new Date().toISOString(), completedAt: null
  };

  const options = {
    doVietsub,
    dstLang,
    customSrtOn,
    customSrt,
    ttsOn,
    wmOn,
    wmBoxes,
    resizeOn,
    trimStart: hasTrim ? trimStart : null,
    trimEnd: hasTrim ? trimEnd : null,
    hasTrim,
    flipH,
    rotate,
    subFont: req.body.subFont || "Arial",
    subColor: req.body.subColor || "#FFFFFF",
    srtColor: req.body.srtColor || "#FFFFFF",
    subSize: req.body.subSize,
    srcLang: req.body.srcLang || "auto",
    wmCorner: req.body.wmCorner || "br",
    wmX: req.body.wmX,
    wmY: req.body.wmY,
    wmW: req.body.wmW,
    wmH: req.body.wmH,
    wmMode: req.body.wmMode === "blur" ? "blur" : "cover",
    resizeW: parseInt(req.body.resizeW, 10) || 854,
    resizeH: parseInt(req.body.resizeH, 10) || 480,
    keepAR: req.body.keepAR !== "0",
    resizeBg: req.body.resizeBg === "blur" ? "blur" : "black",
    backgroundMode: ["blur", "dark", "gradient", "image", "studio"].includes(req.body.backgroundMode) ? req.body.backgroundMode : (req.body.resizeBg === "blur" ? "blur" : "dark"),
    backgroundBlurLevel: Math.min(40, Math.max(2, Number.isFinite(Number(req.body.backgroundBlurLevel)) ? Number(req.body.backgroundBlurLevel) : 22)),
    backgroundBlurZoomPercent: Math.min(150, Math.max(100, Number.isFinite(Number(req.body.backgroundBlurZoomPercent)) ? Number(req.body.backgroundBlurZoomPercent) : 115)),
    backgroundImagePath: backgroundImageFile?.path || null,
    bgBlurStrength: ["soft", "medium", "strong"].includes(req.body.bgBlurStrength) ? req.body.bgBlurStrength : "medium",
    bgBlurZoom: req.body.bgBlurZoom !== "0",
    frameSubjectX: Math.min(100, Math.max(0, Number.isFinite(Number(req.body.frameSubjectX)) ? Number(req.body.frameSubjectX) : 50)),
    frameSubjectY: Math.min(100, Math.max(0, Number.isFinite(Number(req.body.frameSubjectY)) ? Number(req.body.frameSubjectY) : 50)),
    frameCropMode: asBool(req.body.frameCropMode),
    frameLayoutMode: req.body.frameLayoutMode === "fit" ? "fit" : (req.body.frameLayoutMode === "fill" ? "fill" : ""),
    frameZoom: Math.min(180, Math.max(40, Number.isFinite(Number(req.body.frameZoom)) ? Number(req.body.frameZoom) : 100)),
    ttsVoice: req.body.ttsVoice || "vi-female-north",
    origAudio: ["mute", "mix", "lower"].includes(req.body.origAudio) ? req.body.origAudio : "mute"
  };

  const initialLog = "⏳ Đã xếp tác vụ vào bộ xử lý nền. Bạn có thể đóng tab và quay lại sau.\n";
  const status = { ...rec, log: initialLog, workerPid: null, queuedAt: new Date().toISOString() };
  const payload = { jobId, dir, videoPath, userId, cost, durationSec, requestFingerprint, splitOn, splitMode: effectiveSplitMode, splitParts: finalSplitParts, splitSeconds, splitPlatform, rec, options };

  try {
    background.writePayload(jobId, payload);
    background.writeStatus(jobId, status);
    persist({ ...rec, log: initialLog });
    const started = background.startJob(jobId);
    if (!started.ok) throw new Error(started.error || "Không khởi động được bộ xử lý nền.");
  } catch (error) {
    const message = friendlyError(error && error.message ? error.message : String(error));
    const refunded = refundJob(userId, jobId, cost, message);
    background.writeStatus(jobId, { ...status, status: "failed", error: message, refunded: !!refunded.ok, completedAt: new Date().toISOString() });
    persist({ ...rec, status: "failed", log: initialLog + "❌ " + message + "\n", error: message, refunded: !!refunded.ok, completedAt: new Date().toISOString() });
    return res.status(500).json({ success: false, error: message });
  }

  res.json({ success: true, jobId, coinCost: cost, durationSec, splitOn, splitMode: effectiveSplitMode, splitParts: finalSplitParts, splitSeconds, splitPlatform, autoDetectedLong, background: true, newBalance: charged.newBalance });
});

router.get("/user/:userId", (req, res) => {
  if (!canAccessUser(req, req.params.userId)) return res.status(403).json({ success: false, error: "Không có quyền xem lịch sử này." });
  const db = readDB();
  const list = (db.vietsubs || []).filter((item) => item.userId === req.params.userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 30);
  res.json({ success: true, vietsubs: list.map(x=>{const live=background.readStatus(x.id)||{};const status=live.status||x.status;return {...x,...live,status,queuePosition:String(status)==='queued'?background.queuePosition(x.id):null,autoRetryCount:Number(live.autoRetryCount||x.autoRetryCount||0),nextAttemptAt:live.nextAttemptAt||x.nextAttemptAt||null,resourcePressure:live.resourcePressure||x.resourcePressure||null};}) });
});
router.get("/admin/all", (req, res) => {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token || !adminSessions.has(token)) return res.status(401).json({ success: false, error: "Unauthorized" });
  const db = readDB();
  res.json({ success: true, vietsubs: (db.vietsubs || []).slice().reverse() });
});

router.post('/:jobId/cancel', (req, res) => {
  const jobId = String(req.params.jobId || '').trim();
  const live = background.readStatus(jobId);
  const db = readDB();
  const saved = (db.vietsubs || []).find(item => item.id === jobId);
  const ownerId = live?.userId || saved?.userId || '';
  if (!ownerId) return res.status(404).json({ success:false, error:'Không tìm thấy tác vụ Vietsub.' });
  if (!canAccessUser(req, ownerId)) return res.status(403).json({ success:false, error:'Không có quyền hủy tác vụ này.' });
  const result = background.cancelJob(jobId);
  if (!result.ok) return res.status(409).json({ success:false, error:result.error || 'Không thể hủy tác vụ.' });
  if (saved) persist({ ...saved, status:'cancelled', error:null, completedAt:result.status.completedAt, cancelledAt:result.status.cancelledAt || result.status.completedAt, retryCount:Number(result.status.retryCount || saved.retryCount || 0) });
  res.json({ success:true, status:result.status });
});

router.post('/:jobId/retry', (req, res) => {
  const jobId = String(req.params.jobId || '').trim();
  const live = background.readStatus(jobId);
  const db = readDB();
  const saved = (db.vietsubs || []).find(item => item.id === jobId);
  const ownerId = live?.userId || saved?.userId || '';
  if (!ownerId) return res.status(404).json({ success:false, error:'Không tìm thấy tác vụ Vietsub.' });
  if (!canAccessUser(req, ownerId)) return res.status(403).json({ success:false, error:'Không có quyền thử lại tác vụ này.' });
  const status = String(live?.status || saved?.status || '');
  if (!['failed','cancelled'].includes(status)) return res.status(409).json({ success:false, error:'Chỉ có thể thử lại tác vụ đã lỗi hoặc đã hủy.' });
  if (!background.readPayload(jobId)) return res.status(409).json({ success:false, error:'Dữ liệu nguồn của tác vụ đã được dọn, không thể thử lại tự động.' });
  const retryCount = Number(live?.retryCount || saved?.retryCount || 0) + 1;
  if (retryCount > 3) return res.status(429).json({ success:false, error:'Tác vụ này đã thử lại quá 3 lần. Hãy tạo tác vụ mới.' });

  let recharged = 0;
  if (saved?.refunded && Number(saved.coinCost || 0) > 0) {
    const freshDb = readDB();
    const charged = coinLedger.chargeCoin(freshDb, {
      userId: ownerId, amount:Number(saved.coinCost || 0), feature:'vietsub', type:'charge',
      sourceId:`${jobId}:retry:${retryCount}`, title:'Thử lại Vietsub', note:saved.originalName || jobId,
      meta:{ retryOf:jobId, retryCount }
    });
    if (!charged.ok) return res.status(402).json({ success:false, error:charged.error || 'Không đủ Coin để thử lại tác vụ.' });
    writeDB(freshDb); recharged = Number(saved.coinCost || 0);
  }

  const nextStatus = background.writeStatus(jobId, {
    ...(live || saved || {}), status:'queued', workerPid:null, error:null, completedAt:null,
    cancelledAt:null, refunded:false, retryCount, queuedAt:new Date().toISOString(), recovered:true
  });
  if (saved) persist({ ...saved, status:'queued', error:null, completedAt:null, cancelledAt:null, refunded:false, retryCount });
  const started = background.startJob(jobId, { force:true });
  if (!started.ok) {
    if (recharged > 0) {
      const rollbackDb = readDB();
      const rollback = coinLedger.refundCoin(rollbackDb, {
        userId:ownerId, amount:recharged, feature:'vietsub', type:'refund', sourceId:`${jobId}:retry:${retryCount}`,
        title:'Hoàn Coin thử lại Vietsub không khởi động', note:started.error || 'Không khởi động lại được tác vụ.'
      });
      if (rollback.ok) writeDB(rollbackDb);
    }
    return res.status(500).json({ success:false, error:started.error || 'Không khởi động lại được tác vụ.' });
  }
  res.status(202).json({ success:true, status:background.readStatus(jobId) || nextStatus, recharged });
});

router.get("/queue/summary", (req, res) => {
  const userId = req.user?.userId || (process.env.NODE_ENV !== "production" ? String(req.query.userId || "demo_user") : "");
  if (!userId) return res.status(401).json({success:false,error:"Bạn cần đăng nhập."});
  res.json({success:true,queue:background.queueSummary()});
});

router.get("/:jobId", (req, res) => {
  const live = background.readStatus(req.params.jobId);
  if (live) {
    if (!canAccessUser(req, live.userId)) return res.status(403).json({ success: false, error: "Không có quyền xem phiên này." });
    return res.json({ success: true, status: live.status, phase:live.phase||null, queuePosition:live.status==='queued'?background.queuePosition(req.params.jobId):null, log: live.log || "", files: live.files || [], splitInfo: live.splitInfo || null, error: live.error || null, coinCost: live.coinCost, processingSec: live.processingSec || 0, background: true, recovered: !!live.recovered, autoRetryCount:Number(live.autoRetryCount||0), nextAttemptAt:live.nextAttemptAt||null, timeoutAt:live.timeoutAt||null, lastRecoveryReason:live.lastRecoveryReason||null, resourcePressure:live.resourcePressure||null });
  }
  const db = readDB();
  const saved = (db.vietsubs || []).find((item) => item.id === req.params.jobId);
  if (!saved) return res.status(404).json({ success: false, error: "Không tìm thấy phiên." });
  if (!canAccessUser(req, saved.userId)) return res.status(403).json({ success: false, error: "Không có quyền xem phiên này." });
  res.json({ success: true, status: saved.status, phase:saved.phase||null, log: saved.log || "", files: saved.files || [], splitInfo: saved.splitInfo || null, error: saved.error, coinCost: saved.coinCost, processingSec: saved.processingSec, recovered: true });
});

module.exports = router;
