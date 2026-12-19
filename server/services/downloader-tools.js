/**
 * downloader-tools.js — chẩn đoán yt-dlp/ffmpeg và tạo tham số tải cho từng nền tảng.
 * Không chứa secret. Dùng để báo lỗi rõ hơn cho Download/Admin.
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const { PROJECT_ROOT } = require("../storage");

function resolveBin(envVar, names, fallback) {
  const ev = (process.env[envVar] || "").trim();
  if (ev) return ev;
  for (const n of names) {
    const p = path.join(PROJECT_ROOT, n);
    if (fs.existsSync(p)) return p;
  }
  return fallback;
}

const YTDLP  = resolveBin("YTDLP_PATH",  ["yt-dlp.exe", "yt-dlp"], "yt-dlp");
const FFMPEG = resolveBin("FFMPEG_PATH", ["ffmpeg.exe", "ffmpeg"], "ffmpeg");

function commandStatus(name, bin, args) {
  const out = { name, bin, ok: false, version: "", message: "" };
  try {
    const r = spawnSync(bin, args || ["--version"], { encoding: "utf-8", timeout: 7000, windowsHide: true });
    const text = ((r.stdout || "") + (r.stderr || "")).trim();
    out.ok = r.status === 0;
    out.version = text.split(/\r?\n/).find(Boolean) || "";
    out.message = out.ok ? "OK" : (text.slice(-700) || `Không chạy được ${name}`);
    return out;
  } catch (e) {
    out.message = e && e.code === "ENOENT"
      ? `Không tìm thấy ${name}. Hãy cài ${name} hoặc đặt đường dẫn trong .env.`
      : (e && e.message ? e.message : String(e));
    return out;
  }
}

function status() {
  const yt = commandStatus("yt-dlp", YTDLP, ["--version"]);
  const ff = commandStatus("ffmpeg", FFMPEG, ["-version"]);
  return {
    success: true,
    ytdlp: yt,
    ffmpeg: ff,
    ready: !!(yt.ok && ff.ok),
    env: {
      YTDLP_PATH: process.env.YTDLP_PATH || "",
      FFMPEG_PATH: process.env.FFMPEG_PATH || ""
    },
    fallback: fallbackStatus(),
    installTips: [
      "Windows nhanh nhất: winget install yt-dlp.yt-dlp ; winget install Gyan.FFmpeg",
      "Hoặc tải yt-dlp.exe và ffmpeg.exe rồi đặt ngang package.json của project.",
      "Sau khi cài xong hãy đóng/mở lại VS Code hoặc restart server bằng Ctrl+C rồi npm start."
    ]
  };
}

function platformFromUrl(url) {
  const s = String(url || "").toLowerCase();
  if (/douyin\.com|iesdouyin\.com|douyinpic\.com/.test(s)) return { id: "douyin", label: "Douyin" };
  if (/bilibili\.com|b23\.tv/.test(s)) return { id: "bilibili", label: "Bilibili" };
  if (/tiktok\.com|vt\.tiktok\.com/.test(s)) return { id: "tiktok", label: "TikTok" };
  if (/youtube\.com|youtu\.be/.test(s)) return { id: "youtube", label: "YouTube" };
  if (/facebook\.com|fb\.watch/.test(s)) return { id: "facebook", label: "Facebook" };
  if (/instagram\.com/.test(s)) return { id: "instagram", label: "Instagram" };
  if (/capcut\.com/.test(s)) return { id: "capcut", label: "CapCut" };
  return { id: "generic", label: "Video" };
}

function platformArgs(url) {
  const p = platformFromUrl(url);
  const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36";
  const common = ["--user-agent", ua, "--extractor-retries", "3", "--fragment-retries", "3", "--retry-sleep", "fragment:2", "--socket-timeout", "30"];
  if (p.id === "douyin") {
    return common.concat(["--referer", "https://www.douyin.com/", "--add-header", "Origin:https://www.douyin.com"]);
  }
  if (p.id === "bilibili") {
    return common.concat(["--referer", "https://www.bilibili.com/", "--add-header", "Origin:https://www.bilibili.com"]);
  }
  return common;
}

function missingToolsMessage(diag) {
  if (!diag) diag = status();
  if (diag.ready) return "";
  const missing = [];
  if (!diag.ytdlp.ok) missing.push("yt-dlp");
  if (!diag.ffmpeg.ok) missing.push("ffmpeg");
  return "Server/máy bạn đang thiếu " + missing.join(" và ") + ". Cài xong rồi restart VS Code/server mới tải video được.";
}

function explainDownloadError(raw, url) {
  const msg = String(raw || "").toLowerCase();
  const p = platformFromUrl(url);
  if (/enoent|not found|không tìm thấy yt-dlp|spawn yt-dlp/.test(msg)) {
    return "Server chưa có yt-dlp nên không thể tải video. Cài yt-dlp rồi restart server. (Đã hoàn xu)";
  }
  if (/ffmpeg|merg|postprocess|requested format is not available/.test(msg)) {
    return "Server chưa có ffmpeg hoặc ffmpeg chưa nhận trong PATH nên không ghép được video + âm thanh. Cài ffmpeg rồi restart server. (Đã hoàn xu)";
  }
  if (p.id === "douyin" && /cookie|login|sign|verify|captcha|403|forbidden|auth|guest/.test(msg)) {
    return "Douyin thường cần cookie đăng nhập hoặc link công khai trực tiếp. Hãy export cookies.txt từ trình duyệt, upload vào ô Cookies rồi thử lại. (Đã hoàn xu)";
  }
  if (p.id === "bilibili" && /cookie|login|sign|vip|403|forbidden|auth|region|geo/.test(msg)) {
    return "Bilibili link này có thể cần cookie, đăng nhập, VIP hoặc bị giới hạn khu vực. Hãy upload cookies.txt hoặc thử link công khai khác. (Đã hoàn xu)";
  }
  if (/unsupported url|not a valid url|no video formats|extractor|unable to extract/.test(msg)) {
    return "Link chưa đúng dạng video trực tiếp hoặc nền tảng vừa đổi cấu trúc. Hãy thử link chia sẻ trực tiếp và cập nhật yt-dlp. (Đã hoàn xu)";
  }
  if (/timeout|timed out|econn|network|temporarily unavailable|http error 5/.test(msg)) {
    return "Kết nối tới nền tảng video bị gián đoạn. Thử lại sau hoặc dùng link khác. (Đã hoàn xu)";
  }
  return "Không tải được video này. Kiểm tra yt-dlp/ffmpeg, cookie và link video trực tiếp. (Đã hoàn xu)";
}

function cleanEnv(v) {
  return String(v || "").trim().replace(/^['\"]|['\"]$/g, "");
}

function fallbackStatus() {
  const url = cleanEnv(process.env.FALLBACK_DOWNLOADER_API_URL || process.env.DOWNLOADER_API_URL);
  const key = cleanEnv(process.env.FALLBACK_DOWNLOADER_API_KEY || process.env.DOWNLOADER_API_KEY);
  return {
    configured: !!url,
    url: url ? url.replace(/([?&](?:key|token|api_key|apikey|auth)=)[^&]+/ig, "$1***") : "",
    hasKey: !!key,
    label: url ? "Fallback Downloader API" : "Chưa cấu hình fallback API"
  };
}

function pickVideoUrl(payload) {
  if (!payload || typeof payload !== "object") return "";
  const directKeys = ["videoUrl", "downloadUrl", "fileUrl", "mediaUrl", "url", "link"];
  for (const k of directKeys) {
    if (typeof payload[k] === "string" && /^https?:\/\//i.test(payload[k])) return payload[k];
  }
  const nested = [payload.data, payload.result, payload.media, payload.video, payload.download];
  for (const obj of nested) {
    const found = pickVideoUrl(obj);
    if (found) return found;
  }
  const arrays = [payload.files, payload.videos, payload.medias, payload.results, payload.items];
  for (const arr of arrays) {
    if (Array.isArray(arr)) {
      for (const item of arr) {
        const found = typeof item === "string" && /^https?:\/\//i.test(item) ? item : pickVideoUrl(item);
        if (found) return found;
      }
    }
  }
  return "";
}

function extFromContentType(ct, fallbackUrl) {
  const s = String(ct || "").toLowerCase();
  if (s.includes("video/mp4") || s.includes("mp4")) return ".mp4";
  if (s.includes("webm")) return ".webm";
  if (s.includes("quicktime") || s.includes("mov")) return ".mov";
  if (s.includes("matroska") || s.includes("mkv")) return ".mkv";
  try {
    const u = new URL(fallbackUrl || "");
    const m = u.pathname.match(/\.(mp4|webm|mov|mkv)(?:$|[?#])/i);
    if (m) return "." + m[1].toLowerCase();
  } catch (e) {}
  return ".mp4";
}

function safeFileBase(name) {
  return String(name || "fallback_video")
    .replace(/[\\/:*?"<>|\x00-\x1F]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 80) || "fallback_video";
}

async function streamToFile(response, outFile) {
  const { Readable } = require("stream");
  const { pipeline } = require("stream/promises");
  const body = response.body;
  if (!body) throw new Error("Fallback API không trả về dữ liệu video.");
  const nodeStream = typeof body.pipe === "function" ? body : Readable.fromWeb(body);
  await pipeline(nodeStream, fs.createWriteStream(outFile));
}

async function fetchToFile(fileUrl, outDir, filenameHint, append) {
  if (typeof fetch !== "function") throw new Error("Server cần Node.js 18+ để dùng fallback downloader API.");
  const res = await fetch(fileUrl, {
    headers: {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome Safari"
    }
  });
  if (!res.ok) throw new Error("Fallback API trả link video nhưng tải file lỗi HTTP " + res.status);
  const ext = extFromContentType(res.headers.get("content-type"), fileUrl);
  const outFile = path.join(outDir, safeFileBase(filenameHint) + ext);
  if (append) append("• Đang lưu video fallback: " + path.basename(outFile) + "\n");
  await streamToFile(res, outFile);
  const st = fs.statSync(outFile);
  if (!st.size) throw new Error("File fallback tải về rỗng.");
  return outFile;
}

async function downloadViaFallback({ url, quality, platform, outDir, append }) {
  const apiUrl = cleanEnv(process.env.FALLBACK_DOWNLOADER_API_URL || process.env.DOWNLOADER_API_URL);
  const apiKey = cleanEnv(process.env.FALLBACK_DOWNLOADER_API_KEY || process.env.DOWNLOADER_API_KEY);
  if (!apiUrl) throw new Error("Chưa cấu hình FALLBACK_DOWNLOADER_API_URL.");
  if (typeof fetch !== "function") throw new Error("Server cần Node.js 18+ để dùng fallback downloader API.");

  if (append) append("\n• Đang thử Smart Fallback Downloader API...\n");
  const headers = { "content-type": "application/json", "accept": "application/json, video/*, application/octet-stream" };
  if (apiKey) headers.authorization = "Bearer " + apiKey;

  const res = await fetch(apiUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({
      url,
      quality: quality || "best",
      platform: (platform && platform.id) || platformFromUrl(url).id,
      source: "qtb-ai"
    })
  });
  const ct = String(res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok) {
    let text = "";
    try { text = await res.text(); } catch (e) {}
    throw new Error("Fallback API lỗi HTTP " + res.status + (text ? ": " + text.slice(0, 500) : ""));
  }

  if (ct.includes("video/") || ct.includes("application/octet-stream")) {
    const outFile = path.join(outDir, safeFileBase("fallback_" + ((platform && platform.id) || "video")) + extFromContentType(ct, url));
    await streamToFile(res, outFile);
    if (append) append("• Fallback API trả file video trực tiếp.\n");
    return [outFile];
  }

  let payload;
  try { payload = await res.json(); }
  catch (e) { throw new Error("Fallback API không trả JSON hoặc video hợp lệ."); }
  if (payload && payload.success === false) {
    throw new Error(payload.error || payload.message || "Fallback API báo thất bại.");
  }
  const videoUrl = pickVideoUrl(payload);
  if (!videoUrl) throw new Error("Fallback API chưa trả về videoUrl/downloadUrl hợp lệ.");
  const title = payload.title || payload.filename || (payload.data && (payload.data.title || payload.data.filename)) || "fallback_video";
  if (append) append("• Fallback API đã trả link video, đang tải file về server...\n");
  const outFile = await fetchToFile(videoUrl, outDir, title, append);
  return [outFile];
}

module.exports = { YTDLP, FFMPEG, status, fallbackStatus, downloadViaFallback, platformFromUrl, platformArgs, missingToolsMessage, explainDownloadError };
