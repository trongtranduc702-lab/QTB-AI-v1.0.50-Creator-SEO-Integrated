/**
 * Vietsub kiểu 3 — ưu tiên phụ đề có sẵn, không có thì dùng AI.
 *
 * Quy trình:
 *   1. yt-dlp đã tải kèm phụ đề (--write-subs/--write-auto-subs) → tìm file .vi.srt
 *      hoặc .en.srt trong thư mục.
 *   2. Có .vi.srt  → dùng luôn.
 *   3. Có .en.srt (hoặc ngôn ngữ khác) → dịch bằng OpenAI.
 *   4. Không có phụ đề nào → trích âm thanh (ffmpeg) → chép lời bằng Whisper (OpenAI)
 *      → dịch sang tiếng Việt.
 *   5. (Tuỳ chọn) ghép cứng phụ đề vào video bằng ffmpeg.
 *
 * Cần: ffmpeg trên PATH và OPENAI_API_KEY. Toàn bộ AI dùng OpenAI.
 * Nếu không có key → chỉ dùng được phụ đề có sẵn (bước 1-2).
 */
const fs   = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");
const openaiCore = require("./openai-core");
const { DATA_ROOT } = require("../storage");

const env = (k) => (process.env[k] || "").trim();
const FFMPEG = env("FFMPEG_PATH") || "ffmpeg";
const VIETSUB_CACHE_DIR = path.join(DATA_ROOT, "vietsub-cache");

function cacheKey(value) {
  return crypto.createHash("sha1").update(String(value || "")).digest("hex");
}
function fileCacheKey(file, scope) {
  try {
    const stat = fs.statSync(file);
    return cacheKey(`${scope}|${path.resolve(file)}|${stat.size}|${stat.mtimeMs}`);
  } catch (_) { return cacheKey(`${scope}|${file}`); }
}
function readCachedText(file) {
  try { return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null; }
  catch (_) { return null; }
}
function writeCachedText(file, text) {
  try {
    fs.mkdirSync(VIETSUB_CACHE_DIR, { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, String(text || ""), "utf8");
    fs.renameSync(tmp, file);
  } catch (_) {}
}

function boundedConcurrency(name, fallback = 2) {
  const value = Number(env(name));
  return Math.min(3, Math.max(1, Number.isFinite(value) ? Math.floor(value) : fallback));
}

async function mapConcurrent(items, limit, worker) {
  const values = Array.isArray(items) ? items : [];
  const results = new Array(values.length);
  let cursor = 0;
  async function consume() {
    while (true) {
      const index = cursor++;
      if (index >= values.length) return;
      results[index] = await worker(values[index], index);
    }
  }
  const workers = Array.from({ length: Math.min(Math.max(1, limit), values.length || 1) }, () => consume());
  await Promise.all(workers);
  return results;
}

// Tìm file .srt theo ngôn ngữ trong thư mục (yt-dlp đặt tên kiểu video.vi.srt)
function findSrt(dir, langPrefixes, allowAny = true) {
  let files = [];
  try { files = fs.readdirSync(dir); } catch (e) { return null; }
  for (const lang of langPrefixes) {
    const hit = files.find(f => f.toLowerCase().endsWith(".srt") &&
      new RegExp("\\." + lang + "[-.]?", "i").test(f));
    if (hit) return path.join(dir, hit);
  }
  if (!allowAny) return null;
  // bất kỳ .srt nào
  const any = files.find(f => f.toLowerCase().endsWith(".srt"));
  return any ? path.join(dir, any) : null;
}

// Dịch nội dung SRT sang ngôn ngữ đích, GIỮ NGUYÊN số thứ tự + dòng thời gian.
const TARGET_LANG_NAMES = {
  vi: "tiếng Việt", en: "tiếng Anh", zh: "tiếng Trung giản thể",
  ko: "tiếng Hàn", ja: "tiếng Nhật", th: "tiếng Thái"
};
function normalizeTargetLang(code) {
  const lang = String(code || "vi").toLowerCase();
  return Object.prototype.hasOwnProperty.call(TARGET_LANG_NAMES, lang) ? lang : "vi";
}
function splitSrtForTranslation(srtText, maxChars = 12000) {
  const blocks = String(srtText || "").replace(/\r\n/g, "\n").trim().split(/\n\s*\n/);
  const chunks = [];
  let current = "";
  for (const block of blocks) {
    const next = current ? current + "\n\n" + block : block;
    if (current && next.length > maxChars) {
      chunks.push(current);
      current = block;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [String(srtText || "")];
}

async function translateSrtChunk(srtText, targetName) {
  return openaiCore.translateSrtChunk(srtText, targetName);
}

async function translateSrt(srtText, targetLang = "vi", log = () => {}) {
  const lang = normalizeTargetLang(targetLang);
  const targetName = TARGET_LANG_NAMES[lang];
  if (!openaiCore.isConfigured()) throw new Error("Cần OPENAI_API_KEY để dịch phụ đề.");

  const chunks = splitSrtForTranslation(srtText);
  const translatedCache = path.join(VIETSUB_CACHE_DIR, `translate-${cacheKey(`${lang}|${srtText}`)}.srt`);
  const cachedTranslation = readCachedText(translatedCache);
  if (cachedTranslation) {
    log(`• Dùng bản dịch Vietsub đã lưu trong cache (${targetName}).\n`);
    return cachedTranslation;
  }
  const translated = await mapConcurrent(chunks, boundedConcurrency('VIETSUB_TRANSLATE_CONCURRENCY'), async (chunk, i) => {
    if (chunks.length > 1) log(`• Dịch phụ đề đoạn ${i + 1}/${chunks.length} sang ${targetName} bằng OpenAI...\n`);
    return translateSrtChunk(chunk, targetName);
  });
  const output = translated.filter(Boolean).join("\n\n").trim() + "\n";
  writeCachedText(translatedCache, output);
  return output;
}
async function translateSrtToVi(srtText) { return translateSrt(srtText, "vi"); }

// ── Helpers xử lý thời gian SRT (để ghép nhiều đoạn) ────────────────────────────
function srtTimeToMs(t) {
  const m = /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/.exec(t);
  if (!m) return 0;
  return (+m[1])*3600000 + (+m[2])*60000 + (+m[3])*1000 + (+m[4]);
}
function msToSrtTime(ms) {
  const h = Math.floor(ms/3600000); ms%=3600000;
  const mn = Math.floor(ms/60000); ms%=60000;
  const s = Math.floor(ms/1000); const msr = ms%1000;
  const p=(n,l=2)=>String(n).padStart(l,"0");
  return `${p(h)}:${p(mn)}:${p(s)},${p(msr,3)}`;
}
// Dịch toàn bộ mốc thời gian trong 1 đoạn SRT thêm offsetMs
function shiftSrt(srtText, offsetMs) {
  return srtText.replace(/(\d{2}:\d{2}:\d{2}[,.]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[,.]\d{3})/g,
    (_, a, b) => `${msToSrtTime(srtTimeToMs(a)+offsetMs)} --> ${msToSrtTime(srtTimeToMs(b)+offsetMs)}`);
}
// Gộp nhiều đoạn SRT + đánh số lại
function mergeSrt(parts) {
  const blocks = [];
  for (const p of parts) {
    for (const blk of p.split(/\n\s*\n/)) {
      const lines = blk.trim().split("\n");
      if (lines.length >= 2 && /-->/.test(lines[1] || lines[0])) blocks.push(lines);
    }
  }
  return blocks.map((lines, i) => {
    // bỏ số thứ tự cũ nếu có ở dòng đầu
    if (/^\d+$/.test(lines[0])) lines = lines.slice(1);
    return (i+1) + "\n" + lines.join("\n");
  }).join("\n\n") + "\n";
}

const CHUNK_SECONDS = 600; // cắt âm thanh 10 phút/đoạn để vừa giới hạn Whisper (25MB)


// Tên ngôn ngữ gốc (gợi ý cho AI nghe chính xác hơn)
const LANG_NAMES = { zh:"tiếng Trung", en:"tiếng Anh", ko:"tiếng Hàn", ja:"tiếng Nhật", th:"tiếng Thái", vi:"tiếng Việt" };

async function whisperOne(filePath, openai, lang) {
  const buf = fs.readFileSync(filePath);
  const form = new FormData();
  form.append("file", new Blob([buf]), "audio.mp3");
  form.append("model", "whisper-1");
  form.append("response_format", "srt");
  if (lang && lang !== "auto") form.append("language", lang);
  const r = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST", headers: { "Authorization": "Bearer " + openai }, body: form,
  });
  const text = await r.text();
  if (!r.ok) throw new Error("Whisper lỗi: " + text.slice(0, 200));
  return text;
}

// Chép lời video (kể cả VIDEO DÀI) → SRT tiếng gốc. Tự cắt đoạn nếu dài.
async function transcribeToSrt(videoPath, log = () => {}, lang) {
  const openai = env("OPENAI_API_KEY");
  if (!openai) throw new Error("Cần OPENAI_API_KEY để chép lời.");

  const base = videoPath.replace(/\.[^.]+$/, "");
  const audioPath = base + ".audio.mp3";
  // Âm thanh mono 16kHz, bitrate thấp → file nhỏ, vừa giới hạn Whisper
  let ff = spawnSync(FFMPEG, ["-y", "-i", videoPath, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "64k", audioPath], { windowsHide: true });
  if (ff.status !== 0 || !fs.existsSync(audioPath)) throw new Error("Trích âm thanh thất bại (ffmpeg).");

  const sourceSignature = fileCacheKey(videoPath, `video-v2|${lang || 'auto'}`);
  const transcribeOne = async (p, scope = sourceSignature) => {
    const cachePath = path.join(VIETSUB_CACHE_DIR, `transcribe-${cacheKey(scope)}.srt`);
    const cached = readCachedText(cachePath);
    if (cached) {
      log("• Dùng bản chép lời đã lưu trong cache...\n");
      return cached;
    }
    const result = await whisperOne(p, openai, lang);
    writeCachedText(cachePath, result);
    return result;
  };

  const sizeMB = fs.statSync(audioPath).size / (1024 * 1024);
  try {
    if (sizeMB < 24) {
      log("• Chép lời bằng OpenAI Whisper...\n");
      const srt = await transcribeOne(audioPath);
      return srt;
    }
    // Video DÀI → cắt thành nhiều đoạn 10 phút rồi chép lời từng đoạn
    log(`• Video dài (~${Math.round(sizeMB)}MB) — đang cắt thành đoạn 10 phút để chép lời...\n`);
    const segDir = base + "_segs";
    fs.mkdirSync(segDir, { recursive: true });
    const seg = spawnSync(FFMPEG, ["-y", "-i", audioPath, "-f", "segment",
      "-segment_time", String(CHUNK_SECONDS), "-c", "copy",
      path.join(segDir, "chunk%03d.mp3")], { windowsHide: true });
    if (seg.status !== 0) throw new Error("Cắt âm thanh thất bại.");
    const chunks = fs.readdirSync(segDir).filter(f => f.endsWith(".mp3")).sort();
    const parts = await mapConcurrent(chunks, boundedConcurrency('VIETSUB_TRANSCRIBE_CONCURRENCY'), async (chunk, i) => {
      log(`• Chép lời đoạn ${i+1}/${chunks.length}...\n`);
      const srt = await transcribeOne(path.join(segDir, chunk), `${sourceSignature}|chunk|${chunk}`);
      return shiftSrt(srt, i * CHUNK_SECONDS * 1000);
    });
    try { fs.rmSync(segDir, { recursive: true, force: true }); } catch (e) {}
    return mergeSrt(parts);
  } finally {
    try { fs.unlinkSync(audioPath); } catch (e) {}
  }
}

// Ghép cứng phụ đề vào video → trả về đường dẫn video mới.
// Dùng tên phụ đề ĐƠN GIẢN (_sub.srt) để tránh lỗi đường dẫn có dấu cách/ký tự trên Windows.
// Chuyển màu hex (#RRGGBB) sang định dạng ASS (&H00BBGGRR)
function hexToAss(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec((hex || "").trim());
  if (!m) return "&H00FFFFFF"; // mặc định trắng
  const rr = m[1].slice(0, 2), gg = m[1].slice(2, 4), bb = m[1].slice(4, 6);
  return ("&H00" + bb + gg + rr).toUpperCase();
}

const SAFE_FONTS = ["Arial", "Tahoma", "Verdana", "Times New Roman", "Roboto", "Segoe UI", "Calibri"];

function burnSubtitles(videoPath, srtPath, style = {}) {
  const dir = path.dirname(videoPath);
  const simple = path.join(dir, "_sub.srt");
  try { fs.copyFileSync(srtPath, simple); } catch (e) {}
  const outPath = videoPath.replace(/\.[^.]+$/, "") + ".sub.mp4";

  const fontName = SAFE_FONTS.includes(style.fontName) ? style.fontName : "Arial";
  const fontSize = Math.min(48, Math.max(10, parseInt(style.fontSize, 10) || 18));
  const primary  = hexToAss(style.color);
  const fs2 = `FontName=${fontName},FontSize=${fontSize},PrimaryColour=${primary},OutlineColour=&H80000000,BorderStyle=3,Outline=1,Shadow=0`;

  const ff = spawnSync(FFMPEG, [
    "-y", "-i", videoPath,
    "-vf", "subtitles=_sub.srt:force_style='" + fs2 + "'",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
    "-c:a", "copy", outPath,
  ], { cwd: dir, windowsHide: true });
  try { fs.unlinkSync(simple); } catch (e) {}
  if (ff.status !== 0 || !fs.existsSync(outPath)) throw new Error("Ghép phụ đề thất bại (ffmpeg).");
  return outPath;
}

/**
 * Tạo phụ đề AI theo ngôn ngữ người dùng chọn.
 * Giữ tên makeVietsub để tương thích với các route cũ.
 */
async function makeVietsub(videoPath, dir, burn, log = () => {}, subStyle = {}, srcLang, dstLang = "vi") {
  const targetLang = normalizeTargetLang(dstLang);
  const targetName = TARGET_LANG_NAMES[targetLang];

  // Ưu tiên phụ đề đúng ngôn ngữ đích nếu yt-dlp đã tải sẵn.
  let targetSrt = findSrt(dir, [targetLang], false);
  if (targetSrt) {
    log(`✔ Tìm thấy phụ đề ${targetName} có sẵn.\n`);
  } else {
    const preferredSource = srcLang && srcLang !== "auto" ? [srcLang] : [];
    const sourceSrt = findSrt(dir, [...preferredSource, "vi", "en", "zh", "ko", "ja", "th"], true);
    let outputText;

    if (sourceSrt) {
      log(`✔ Có phụ đề gốc, đang dịch sang ${targetName} bằng AI...\n`);
      outputText = await translateSrt(fs.readFileSync(sourceSrt, "utf-8"), targetLang, log);
    } else {
      log("• Không có phụ đề sẵn — đang nghe và chép lời bằng AI...\n");
      const sourceText = await transcribeToSrt(videoPath, log, srcLang);
      if (srcLang && srcLang !== "auto" && srcLang === targetLang) {
        outputText = sourceText;
      } else {
        log(`• Đang dịch sang ${targetName}...\n`);
        outputText = await translateSrt(sourceText, targetLang, log);
      }
    }

    targetSrt = videoPath.replace(/\.[^.]+$/, "") + `.${targetLang}.srt`;
    fs.writeFileSync(targetSrt, outputText, "utf-8");
  }

  const result = {
    srtPath: targetSrt,
    targetSrtPath: targetSrt,
    targetLang,
    note: `Đã tạo phụ đề ${targetName}.`
  };
  if (targetLang === "vi") result.viSrtPath = targetSrt;
  if (burn) {
    log("• Đang ghép phụ đề vào video...\n");
    result.burnedPath = burnSubtitles(videoPath, targetSrt, subStyle);
  }
  return result;
}

module.exports = {
  makeVietsub, findSrt, translateSrt, translateSrtToVi, transcribeToSrt, burnSubtitles,
  normalizeTargetLang, TARGET_LANG_NAMES
};
