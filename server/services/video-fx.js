/**
 * video-fx.js — Xử lý hình ảnh video: XÓA / LÀM MỜ watermark bằng ffmpeg.
 *  - mode "cover": dùng filter delogo (nội suy điểm ảnh xung quanh để xoá logo)
 *  - mode "blur" : làm mờ vùng watermark (boxblur overlay)
 * Vùng watermark: góc preset hoặc toạ độ pixel tuỳ chỉnh (kéo hộp tay).
 */
const path = require("path");
const fs = require("fs");
const { spawnSync } = require("child_process");

const PROJECT_ROOT = path.join(__dirname, "..", "..");
function resolveBin(envVar, names, fallback) {
  const ev = (process.env[envVar] || "").trim();
  if (ev) return ev;
  for (const n of names) { const p = path.join(PROJECT_ROOT, n); if (fs.existsSync(p)) return p; }
  return fallback;
}
const FFMPEG  = resolveBin("FFMPEG_PATH",  ["ffmpeg.exe", "ffmpeg"],   "ffmpeg");
const FFPROBE = resolveBin("FFPROBE_PATH", ["ffprobe.exe", "ffprobe"], "ffprobe");

function probeWH(file) {
  try {
    const r = spawnSync(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=s=x:p=0", file], { windowsHide: true, encoding: "utf-8" });
    const [w, h] = (r.stdout || "").trim().split("x").map(n => parseInt(n, 10));
    return { w: w || 0, h: h || 0 };
  } catch (e) { return { w: 0, h: 0 }; }
}

// Tính vùng watermark theo góc preset (~30% rộng, ~12% cao)
function regionFor(corner, W, H) {
  if (corner === "moving") {
    const m = Math.round(W * 0.02);
    return { x: m, y: Math.round(H * 0.62), w: W - 2 * m, h: Math.round(H * 0.34) };
  }
  const w = Math.max(20, Math.round(W * 0.32));
  const h = Math.max(20, Math.round(H * 0.12));
  const m = Math.round(W * 0.02);
  let x = W - w - m, y = H - h - m; // br default
  if (corner === "bl") { x = m; y = H - h - m; }
  else if (corner === "tr") { x = W - w - m; y = m; }
  else if (corner === "tl") { x = m; y = m; }
  x = Math.min(Math.max(1, x), W - w - 1);
  y = Math.min(Math.max(1, y), H - h - 1);
  return { x, y, w, h };
}

function safeBlurRadius(w, h, preferred = 14) {
  const maxRadius = Math.max(1, Math.floor((Math.min(Number(w) || 2, Number(h) || 2) - 2) / 4));
  return Math.max(1, Math.min(Math.max(1, Number(preferred) || 14), maxRadius));
}

/**
 * Xóa/làm mờ watermark → trả về đường dẫn video mới (.wm.mp4).
 * @param {string} videoPath
 * @param {{corner?:string, mode?:string, wmX?:number, wmY?:number, wmW?:number, wmH?:number}} opts
 *   corner: br|bl|tr|tl|moving|custom|scatter ; mode: cover|blur
 *   wmX,wmY,wmW,wmH: toạ độ pixel tuỳ chỉnh (khi corner="custom")
 */
function removeWatermark(videoPath, opts = {}) {
  const corner = opts.corner || "br";
  const { w: W, h: H } = probeWH(videoPath);
  if (!W || !H) throw new Error("Không đọc được kích thước video để xử lý watermark.");

  const out = videoPath.replace(/\.[^.]+$/, "") + ".wm.mp4";
  let vf;

  // Toạ độ tuỳ chỉnh (user kéo hộp trên UI)
  let region = null;
  if (corner === "custom" && opts.wmX != null && opts.wmW != null) {
    let x = Math.max(1, parseInt(opts.wmX, 10) || 1);
    let y = Math.max(1, parseInt(opts.wmY, 10) || 1);
    let w = Math.max(10, parseInt(opts.wmW, 10) || 100);
    let h = Math.max(6,  parseInt(opts.wmH, 10) || 40);
    x = Math.min(x, W - w - 1);
    y = Math.min(y, H - h - 1);
    region = { x, y, w, h };
  }

  const mode = (corner === "moving" || opts.mode === "blur") ? "blur" : "cover";

  if (corner === "moving") {
    const m = Math.round(W * 0.02);
    const { x, y, w, h } = { x: m, y: Math.round(H * 0.62), w: W - 2 * m, h: Math.round(H * 0.34) };
    vf = `split[a][b];[b]crop=${w}:${h}:${x}:${y},boxblur=${safeBlurRadius(w,h,14)}:1[c];[a][c]overlay=${x}:${y}`;
  } else if (corner === "scatter") {
    const bandH = Math.round(H * 0.16);
    const yTop = 1, yBot = H - bandH - 1;
    vf = `split=3[a][b][c];` +
         `[b]crop=${W}:${bandH}:0:${yTop},boxblur=${safeBlurRadius(W,bandH,16)}:1[tb];` +
         `[c]crop=${W}:${bandH}:0:${yBot},boxblur=${safeBlurRadius(W,bandH,16)}:1[bb];` +
         `[a][tb]overlay=0:${yTop}[m];[m][bb]overlay=0:${yBot}`;
  } else {
    const { x, y, w, h } = region || regionFor(corner, W, H);
    if (mode === "blur") {
      vf = `split[a][b];[b]crop=${w}:${h}:${x}:${y},boxblur=${safeBlurRadius(w,h,14)}:1[c];[a][c]overlay=${x}:${y}`;
    } else {
      vf = `delogo=x=${x}:y=${y}:w=${w}:h=${h}`;
    }
  }

  const ff = spawnSync(FFMPEG, [
    "-y", "-i", videoPath, "-vf", vf,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "copy", out
  ], { windowsHide: true });
  if (ff.status !== 0 || !fs.existsSync(out)) {
    throw new Error("Xử lý watermark thất bại (ffmpeg)" + (ff.stderr ? ": " + ff.stderr.toString().slice(-160) : ""));
  }
  return out;
}



function normalizeWatermarkRegion(opts, W, H) {
  const corner = opts && opts.corner ? String(opts.corner) : "br";
  if (corner === "custom" && opts.wmX != null && opts.wmW != null) {
    let w = Math.max(10, parseInt(opts.wmW, 10) || 100);
    let h = Math.max(6, parseInt(opts.wmH, 10) || 40);
    w = Math.min(w, Math.max(10, W - 2));
    h = Math.min(h, Math.max(6, H - 2));
    let x = Math.max(1, parseInt(opts.wmX, 10) || 1);
    let y = Math.max(1, parseInt(opts.wmY, 10) || 1);
    x = Math.min(x, Math.max(1, W - w - 1));
    y = Math.min(y, Math.max(1, H - h - 1));
    return { corner, x, y, w, h };
  }
  if (corner === "moving") {
    const m = Math.round(W * 0.02);
    return { corner, x: m, y: Math.round(H * 0.62), w: W - 2 * m, h: Math.round(H * 0.34) };
  }
  return { corner, ...regionFor(corner, W, H) };
}

/**
 * Xử lý nhiều vùng watermark trong MỘT lần encode.
 * Trước đây mỗi box gọi removeWatermark() một lần => N box = N lần encode toàn video.
 * Hàm này giữ đúng thứ tự hiệu ứng nhưng chỉ encode một lần, nhanh hơn rõ với 2+ box.
 */
function removeWatermarks(videoPath, boxes = []) {
  const list = (Array.isArray(boxes) ? boxes : []).filter(Boolean);
  if (!list.length) return videoPath;
  if (list.length === 1) return removeWatermark(videoPath, list[0]);

  const { w: W, h: H } = probeWH(videoPath);
  if (!W || !H) throw new Error("Không đọc được kích thước video để xử lý watermark.");
  const out = videoPath.replace(/\.[^.]+$/, "") + ".wm.mp4";

  const graph = [];
  let current = "0:v";
  list.forEach((opts, index) => {
    const region = normalizeWatermarkRegion(opts, W, H);
    const next = `wm${index}`;
    const corner = region.corner;
    const mode = (corner === "moving" || opts.mode === "blur") ? "blur" : "cover";

    if (corner === "scatter") {
      const bandH = Math.max(6, Math.round(H * 0.16));
      const yTop = 1, yBot = Math.max(1, H - bandH - 1);
      graph.push(`[${current}]split=3[wm${index}a][wm${index}b][wm${index}c]`);
      graph.push(`[wm${index}b]crop=${W}:${bandH}:0:${yTop},boxblur=${safeBlurRadius(W,bandH,16)}:1[wm${index}tb]`);
      graph.push(`[wm${index}c]crop=${W}:${bandH}:0:${yBot},boxblur=${safeBlurRadius(W,bandH,16)}:1[wm${index}bb]`);
      graph.push(`[wm${index}a][wm${index}tb]overlay=0:${yTop}[wm${index}m]`);
      graph.push(`[wm${index}m][wm${index}bb]overlay=0:${yBot}[${next}]`);
    } else if (mode === "blur") {
      const { x, y, w, h } = region;
      graph.push(`[${current}]split[wm${index}a][wm${index}b]`);
      graph.push(`[wm${index}b]crop=${w}:${h}:${x}:${y},boxblur=${safeBlurRadius(w,h,14)}:1[wm${index}c]`);
      graph.push(`[wm${index}a][wm${index}c]overlay=${x}:${y}[${next}]`);
    } else {
      const { x, y, w, h } = region;
      graph.push(`[${current}]delogo=x=${x}:y=${y}:w=${w}:h=${h}[${next}]`);
    }
    current = next;
  });

  const ff = spawnSync(FFMPEG, [
    "-y", "-i", videoPath,
    "-filter_complex", graph.join(";"),
    "-map", `[${current}]`, "-map", "0:a?",
    "-c:v", "libx264", "-preset", "superfast", "-crf", "23", "-c:a", "copy", out
  ], { windowsHide: true });
  if (ff.status !== 0 || !fs.existsSync(out)) {
    try { fs.unlinkSync(out); } catch (_) {}
    // Fallback tương thích: xử lý tuần tự như bản cũ nếu filter graph không chạy trên FFmpeg hiện tại.
    let currentPath = videoPath;
    for (const opts of list) {
      const nextPath = removeWatermark(currentPath, opts);
      if (currentPath !== videoPath && currentPath !== nextPath) { try { fs.unlinkSync(currentPath); } catch (_) {} }
      currentPath = nextPath;
    }
    return currentPath;
  }
  return out;
}


/**
 * Trim video theo thời gian start → end (giây).
 */
function trimVideo(videoPath, { start = 0, end = null, fast = false } = {}) {
  const out = videoPath.replace(/\.[^.]+$/, "") + ".trim.mp4";
  const safeStart = Math.max(0, Number(start) || 0);
  const safeEnd = end != null && Number(end) > safeStart ? Number(end) : null;
  if (fast) {
    const fastArgs = ["-y"];
    if (safeStart > 0) fastArgs.push("-ss", safeStart.toFixed(3));
    fastArgs.push("-i", videoPath);
    if (safeEnd != null) fastArgs.push("-t", (safeEnd - safeStart).toFixed(3));
    fastArgs.push("-map", "0:v:0", "-map", "0:a?", "-c", "copy", "-avoid_negative_ts", "make_zero", out);
    const fastResult = spawnSync(FFMPEG, fastArgs, { windowsHide: true });
    if (fastResult.status === 0 && fs.existsSync(out) && fs.statSync(out).size > 1024) return out;
    try { fs.unlinkSync(out); } catch (_) {}
  }
  const args = ["-y"];
  if (safeStart > 0) args.push("-ss", safeStart.toFixed(3));
  args.push("-i", videoPath);
  if (safeEnd != null) args.push("-to", (safeEnd - safeStart).toFixed(3));
  args.push("-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-c:a", "aac", out);
  const ff = spawnSync(FFMPEG, args, { windowsHide: true });
  if (ff.status !== 0 || !require("fs").existsSync(out))
    throw new Error("Trim video thất bại (ffmpeg)" + (ff.stderr ? ": " + ff.stderr.toString().slice(-120) : ""));
  return out;
}

module.exports = { removeWatermark, removeWatermarks, trimVideo };
