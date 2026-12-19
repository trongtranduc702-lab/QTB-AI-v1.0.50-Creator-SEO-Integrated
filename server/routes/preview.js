/**
 * /api/preview — Tải video chất lượng thấp (360p) để xem trước. MIỄN PHÍ, không trừ xu.
 * POST /api/preview  { url }
 * → { success, previewUrl, platform }
 */
const express = require("express");
const crypto  = require("crypto");
const path    = require("path");
const fs      = require("fs");
const { spawnSync } = require("child_process");

const { PROJECT_ROOT, PREVIEWS_DIR } = require("../storage");

const router = express.Router();

function resolveBin(envVar, names, fallback) {
  const ev = (process.env[envVar] || "").trim();
  if (ev) return ev;
  for (const n of names) { const p = path.join(PROJECT_ROOT, n); if (fs.existsSync(p)) return p; }
  return fallback;
}
const YTDLP  = resolveBin("YTDLP_PATH",  ["yt-dlp.exe", "yt-dlp"],   "yt-dlp");
const FFMPEG = resolveBin("FFMPEG_PATH", ["ffmpeg.exe", "ffmpeg"],   "ffmpeg");

// Tự dọn preview cũ hơn 2 tiếng
function cleanOldPreviews() {
  try {
    const now = Date.now();
    for (const d of fs.readdirSync(PREVIEWS_DIR)) {
      const full = path.join(PREVIEWS_DIR, d);
      try {
        const st = fs.statSync(full);
        if (st.isDirectory() && now - st.mtimeMs > 2 * 60 * 60 * 1000) {
          fs.rmSync(full, { recursive: true, force: true });
        }
      } catch (e) {}
    }
  } catch (e) {}
}

function detectPlatform(url) {
  if (/tiktok\.com/i.test(url))  return "tiktok";
  if (/douyin\.com/i.test(url))  return "douyin";
  if (/bilibili\.com|b23\.tv/i.test(url)) return "bilibili";
  if (/youtube\.com|youtu\.be/i.test(url)) return "youtube";
  if (/facebook\.com|fb\.watch/i.test(url)) return "facebook";
  if (/instagram\.com/i.test(url)) return "instagram";
  if (/twitter\.com|x\.com/i.test(url)) return "twitter";
  return "other";
}

router.post("/", (req, res) => {
  const { url } = req.body;
  const ownerId = req.user?.userId || (process.env.NODE_ENV !== "production" ? String(req.body?.userId || "demo_user") : "");
  if (!ownerId) return res.status(401).json({ success:false, error:"Vui lòng đăng nhập để xem trước." });
  if (!url || !/^https?:\/\//i.test(url))
    return res.status(400).json({ success: false, error: "Link không hợp lệ." });

  try { fs.mkdirSync(PREVIEWS_DIR, { recursive: true }); } catch (e) {}
  cleanOldPreviews();

  const id  = crypto.randomBytes(8).toString("hex");
  const dir = path.join(PREVIEWS_DIR, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, ".owner.json"), JSON.stringify({ ownerId:String(ownerId), createdAt:new Date().toISOString() }), "utf8");

  const platform = detectPlatform(url);

  // yt-dlp: tải chất lượng thấp nhất, nhanh, giới hạn 60MB
  const args = [
    "--format", "worstvideo[height<=360][ext=mp4]+worstaudio/worst[height<=360]/worst",
    "--max-filesize", "60M",
    "--no-playlist",
    "--merge-output-format", "mp4",
    "--no-embed-subs",
    "--no-embed-thumbnail",
    "--output", path.join(dir, "preview.%(ext)s"),
    "--socket-timeout", "30",
  ];
  if (FFMPEG !== "ffmpeg") args.push("--ffmpeg-location", FFMPEG);
  args.push(url);

  const result = spawnSync(YTDLP, args, { windowsHide: true, timeout: 90000, encoding: "utf-8" });

  // Tìm file đã tải
  let vidFile;
  try {
    vidFile = fs.readdirSync(dir).find(f => /\.(mp4|webm|mkv|mov)$/i.test(f));
  } catch (e) {}

  if (!vidFile) {
    fs.rmSync(dir, { recursive: true, force: true });
    const errMsg = (result.stderr || result.stdout || "").slice(-300);
    console.error("[preview] yt-dlp failed:", errMsg);
    return res.status(500).json({ success: false, error: "Không thể tải xem trước. Có thể link bị khoá vùng hoặc cần đăng nhập." });
  }

  return res.json({
    success: true,
    previewUrl: `/previews/${id}/${encodeURIComponent(vidFile)}`,
    platform
  });
});

module.exports = router;
