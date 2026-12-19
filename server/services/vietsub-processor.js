const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const { readDB, writeDB } = require('../data/db');
const subtitle = require('./subtitle');
const videoFx = require('./video-fx');
const ttsService = require('./tts');
const { friendlyError } = require('./friendly-error');
const { PROJECT_ROOT } = require('../storage');
const coinLedger = require('./coin-ledger');


function isValidVideo(file) {
  try {
    if (!file || !fs.existsSync(file) || fs.statSync(file).size < 1024) return false;
    const r = spawnSync(FFPROBE, ['-v','error','-select_streams','v:0','-show_entries','stream=codec_type:format=duration','-of','json',file], { windowsHide:true, encoding:'utf8' });
    if (r.status !== 0) return false;
    const data = JSON.parse(String(r.stdout || '{}'));
    return Array.isArray(data.streams) && data.streams.length > 0 && Number(data.format && data.format.duration) > 0;
  } catch (_) { return false; }
}
function cleanupPartialExports(dir) {
  try {
    for (const name of fs.readdirSync(dir)) {
      if (/\.partial(?:-[^.]+)?\.mp4$/i.test(name) || /\.exporting$/i.test(name)) {
        try { fs.rmSync(path.join(dir,name), { recursive:true, force:true }); } catch (_) {}
      }
    }
  } catch (_) {}
}
function atomicPublishVideo(source, target) {
  if (!source || !fs.existsSync(source)) throw new Error('Không tìm thấy video nguồn để xuất kết quả.');
  fs.mkdirSync(path.dirname(target), { recursive:true });
  const tmp = `${target}.partial-${process.pid}.mp4`;
  try { fs.rmSync(tmp, { force:true }); } catch (_) {}
  fs.copyFileSync(source, tmp);
  if (!isValidVideo(tmp)) { try { fs.rmSync(tmp,{force:true}); } catch (_) {} throw new Error('Video xuất tạm không hợp lệ.'); }
  try { fs.rmSync(target, { force:true }); } catch (_) {}
  fs.renameSync(tmp, target);
  return target;
}
function expectedSplitOutputs({ splitOn, splitMode, splitParts, durationSec, splitSeconds, splitPlatform, options }) {
  if (!splitOn) return ['output.mp4'];
  const platform = splitPlatform === 'shorts' ? 'shorts' : splitPlatform === 'tiktok' ? 'tiktok' : 'video';
  let count = 0;
  if (splitMode === 'parts') count = Math.max(0, Number(splitParts || 0));
  else {
    const effectiveDuration = options && options.hasTrim ? Math.max(0.1, Number(options.trimEnd) - Number(options.trimStart)) : Number(durationSec || 0);
    count = Math.max(1, Math.ceil(effectiveDuration / Math.max(1, Number(splitSeconds || 60))));
  }
  if (!count) return [];
  return Array.from({length:count},(_,i)=>`${platform}-part-${String(i+1).padStart(3,'0')}.mp4`);
}
function recoverCompletedExport(dir, config) {
  cleanupPartialExports(dir);
  const names = expectedSplitOutputs(config);
  if (!names.length || !names.every((name)=>isValidVideo(path.join(dir,name)))) return null;
  return names;
}

function resolveBin(envVar, names, fallback) {
  const ev = String(process.env[envVar] || '').trim();
  if (ev) return ev;
  for (const name of names) {
    const candidate = path.join(PROJECT_ROOT, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return fallback;
}

const FFMPEG = resolveBin('FFMPEG_PATH', ['ffmpeg.exe', 'ffmpeg'], 'ffmpeg');
const FFPROBE = resolveBin('FFPROBE_PATH', ['ffprobe.exe', 'ffprobe'], 'ffprobe');

function narrationConcurrency() {
  const value = Number(process.env.VIETSUB_TTS_CONCURRENCY || 3);
  return Math.min(4, Math.max(1, Number.isFinite(value) ? Math.floor(value) : 3));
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
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), values.length || 1) }, consume));
  return results;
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
    userId,
    amount,
    feature: 'vietsub',
    type: 'refund',
    sourceId: jobId,
    title: 'Hoàn Coin Vietsub lỗi',
    note
  });
  if (result.ok) writeDB(db);
  return result;
}

function hasAudio(file) {
  try {
    const result = spawnSync(FFPROBE, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'csv=p=0', file], {
      windowsHide: true,
      encoding: 'utf-8'
    });
    return result.status === 0 && !!String(result.stdout || '').trim();
  } catch (_) { return false; }
}

function listOutputs(dir) {
  try {
    return fs.readdirSync(dir)
      .filter((name) => name === 'output.mp4' || /^(?:tiktok|shorts|video)-part-\d{3}\.mp4$/i.test(name) || /\.srt$/i.test(name))
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
      .map((name) => ({ name, url: '/downloads/' + path.basename(dir) + '/' + encodeURIComponent(name) }));
  } catch (_) { return []; }
}

function splitProcessedVideo(inputPath, dir, seconds, platform) {
  const safePlatform = platform === 'shorts' ? 'shorts' : platform === 'tiktok' ? 'tiktok' : 'video';
  const segmentSeconds = Math.min(600, Math.max(15, Math.round(Number(seconds) || (safePlatform === 'shorts' ? 180 : 60))));
  const pattern = path.join(dir, `${safePlatform}-part-%03d.mp4`);
  for (const name of fs.readdirSync(dir)) {
    if (new RegExp(`^${safePlatform}-part-\\d{3}\\.mp4$`, 'i').test(name)) {
      try { fs.unlinkSync(path.join(dir, name)); } catch (_) {}
    }
  }
  const args = [
    '-y', '-i', inputPath,
    '-map', '0:v:0', '-map', '0:a?',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
    '-sc_threshold', '0',
    '-c:a', 'aac', '-b:a', '160k',
    '-force_key_frames', `expr:gte(t,n_forced*${segmentSeconds})`,
    '-f', 'segment', '-segment_time', String(segmentSeconds),
    '-segment_time_delta', '0.05',
    '-segment_start_number', '1', '-reset_timestamps', '1',
    '-segment_format', 'mp4', pattern
  ];
  const result = spawnSync(FFMPEG, args, { windowsHide: true });
  const files = fs.readdirSync(dir)
    .filter((name) => new RegExp(`^${safePlatform}-part-\\d{3}\\.mp4$`, 'i').test(name))
    .sort();
  if (result.status !== 0 || !files.length) {
    throw new Error('Tự chia video thành các phần thất bại. Kiểm tra ffmpeg và dung lượng trống.');
  }
  return { files, segmentSeconds, platform: safePlatform };
}

function buildResizeSpec(width, height, keepAR, bgMode, blurStrength = 'medium', blurZoom = true, focusX = 50, focusY = 50, cropMode = false, layoutMode = '', frameZoom = 100, backgroundMode = '', backgroundBlurLevel = 22, backgroundBlurZoomPercent = 115, useImageBackground = false) {
  const w = parseInt(width, 10) || 0;
  const h = parseInt(height, 10) || 0;
  const legacyMode = bgMode === 'blur' ? 'blur' : 'dark';
  const mode = ['blur', 'dark', 'gradient', 'image', 'studio'].includes(backgroundMode) ? backgroundMode : legacyMode;
  const blurMap = {
    soft: { blur: '22:8', dark: -0.06, contrast: 1.03, saturation: 0.98 },
    medium: { blur: '32:10', dark: -0.10, contrast: 1.05, saturation: 0.96 },
    strong: { blur: '40:14', dark: -0.14, contrast: 1.07, saturation: 0.94 }
  };
  const cfg = blurMap[blurStrength] || blurMap.medium;
  if (!w && !h) return null;

  const rawFx = Number(focusX), rawFy = Number(focusY);
  const fx = Math.min(1, Math.max(0, Number.isFinite(rawFx) ? rawFx / 100 : 0.5));
  const fy = Math.min(1, Math.max(0, Number.isFinite(rawFy) ? rawFy / 100 : 0.5));
  const zoom = Math.min(1.8, Math.max(0.4, (Number(frameZoom) || 100) / 100));
  const frameMode = layoutMode === 'fit' ? 'fit' : (layoutMode === 'fill' ? 'fill' : '');

  // Preset từ trang Khung nền: render cùng cấu trúc preview ở background.html.
  if (frameMode && w && h) {
    let bg;
    const blurValue = Math.min(40, Math.max(2, Number(backgroundBlurLevel) || 22));
    const radius = Math.max(3, Math.round(blurValue * 1.2));
    const power = Math.max(2, Math.round(blurValue / 2.8));
    const bgScale = Math.min(1.5, Math.max(1, (Number(backgroundBlurZoomPercent) || (blurZoom ? 115 : 100)) / 100));
    const bgW = Math.max(w, Math.ceil(w * bgScale / 2) * 2);
    const bgH = Math.max(h, Math.ceil(h * bgScale / 2) * 2);
    if (mode === 'image' && useImageBackground) {
      bg = `[1:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1[bg]`;
    } else if (mode === 'gradient') {
      bg = `[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,boxblur=${Math.max(14, radius)}:${power},hue=h=20:s=1.5,eq=brightness=-0.14:contrast=1.08:saturation=1.42[bg]`;
    } else if (mode === 'studio') {
      bg = `[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,boxblur=${Math.max(12, radius - 2)}:${power},eq=brightness=-0.35:contrast=1.2:saturation=.64[bg]`;
    } else if (mode === 'dark') {
      bg = `[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,boxblur=${Math.max(10, radius)}:${power},eq=brightness=-0.64:contrast=1.08:saturation=.7[bg]`;
    } else {
      bg = `[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-ow)/2:(ih-oh)/2,boxblur=${radius}:${power},eq=brightness=-0.1:contrast=1.04:saturation=.96[bg]`;
    }

    if (frameMode === 'fit') {
      let fw = Math.max(2, Math.round(w * zoom / 2) * 2);
      let fh = Math.max(2, Math.round((fw * 9 / 16) / 2) * 2);
      const maxH = h * .92 * zoom;
      if (fh > maxH) {
        fh = Math.max(2, Math.round(maxH / 2) * 2);
        fw = Math.max(2, Math.round((fh * 16 / 9) / 2) * 2);
      }
      const cropX = `(iw-ow)*${fx.toFixed(4)}`;
      const cropY = `(ih-oh)*${fy.toFixed(4)}`;
      return {
        kind: 'complex',
        filter: `${bg};[0:v]scale=${fw}:${fh}:force_original_aspect_ratio=increase,crop=${fw}:${fh}:${cropX}:${cropY},setsar=1[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`,
        needsBackgroundImage: mode === 'image' && useImageBackground
      };
    }

    const maxW = Math.max(2, Math.round(w * .92 * zoom / 2) * 2);
    const maxH = Math.max(2, Math.round(h * .92 * zoom / 2) * 2);
    return {
      kind: 'complex',
      filter: `${bg};[0:v]scale=${maxW}:${maxH}:force_original_aspect_ratio=decrease,setsar=1[fg];[bg][fg]overlay=(W-w)*${fx.toFixed(4)}:(H-h)*${fy.toFixed(4)},setsar=1[v]`,
      needsBackgroundImage: mode === 'image' && useImageBackground
    };
  }

  // Tương thích job cũ không có frameLayoutMode.
  if (cropMode && w && h) {
    return {
      kind: 'vf',
      filter: `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-ow)*${fx.toFixed(4)}:(ih-oh)*${fy.toFixed(4)},setsar=1`
    };
  }
  if (keepAR && w && h) {
    if (mode === 'blur') {
      const bgScale = blurZoom ? 1.08 : 1;
      const bgW = Math.max(w, Math.round(w * bgScale));
      const bgH = Math.max(h, Math.round(h * bgScale));
      return {
        kind: 'complex',
        filter: `[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=${cfg.blur},eq=brightness=${cfg.dark}:contrast=${cfg.contrast}:saturation=${cfg.saturation}[bg];[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)*${fx.toFixed(4)}:(H-h)*${fy.toFixed(4)},setsar=1[v]`
      };
    }
    return { kind: 'complex', filter: `color=c=black:s=${w}x${h}[bg];[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)*${fx.toFixed(4)}:(H-h)*${fy.toFixed(4)},setsar=1[v]` };
  }
  if (w && h) return { kind: 'vf', filter: `scale=${w}:${h},setsar=1` };
  if (w) return { kind: 'vf', filter: `scale=${w}:-2,setsar=1` };
  return { kind: 'vf', filter: `scale=-2:${h},setsar=1` };
}

function subtitleToPlainText(text) {
  return String(text || '')
    .replace(/^WEBVTT[^\n]*$/gim, '')
    .replace(/^\s*\d+\s*$/gm, '')
    .replace(/^.*-->.*$/gm, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCueText(text) {
  return String(text || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+\}/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Đọc SRT/VTT thành các câu có timestamp để TTS bám đúng từng câu phụ đề.
 * start/end dùng giây để thuận tiện ghép audio bằng FFmpeg.
 */
function parseSubtitleCues(input) {
  const normalized = String(input || '')
    .replace(/^\uFEFF/, '')
    .replace(/^WEBVTT[^\n]*\n+/i, '')
    .replace(/\r/g, '')
    .trim();
  if (!normalized) return [];

  const blocks = normalized.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  const cues = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trimEnd());
    const timeIndex = lines.findIndex((line) => line.includes('-->'));
    if (timeIndex < 0) continue;
    const timing = lines[timeIndex].split('-->');
    if (timing.length < 2) continue;
    const rawStart = timing[0].trim().split(/\s+/)[0];
    const rawEnd = timing[1].trim().split(/\s+/)[0];
    const startMs = parseSrtTime(rawStart);
    const endMs = parseSrtTime(rawEnd);
    const text = cleanCueText(lines.slice(timeIndex + 1).join(' '));
    if (startMs == null || endMs == null || endMs <= startMs || !text) continue;
    cues.push({ start: startMs / 1000, end: endMs / 1000, text });
  }
  return cues.sort((a, b) => a.start - b.start || a.end - b.end);
}

function probeMediaDurationSec(file) {
  try {
    const result = spawnSync(FFPROBE, [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file
    ], { windowsHide: true, encoding: 'utf-8' });
    const value = Number(String(result.stdout || '').trim());
    return result.status === 0 && Number.isFinite(value) && value > 0 ? value : 0;
  } catch (_) { return 0; }
}

function atempoChain(rate) {
  let value = Number(rate);
  if (!Number.isFinite(value) || value <= 0) value = 1;
  const filters = [];
  while (value > 2.0) { filters.push('atempo=2.0'); value /= 2.0; }
  while (value < 0.5) { filters.push('atempo=0.5'); value /= 0.5; }
  filters.push(`atempo=${Math.max(0.5, Math.min(2, value)).toFixed(6)}`);
  return filters.join(',');
}

function makeSilenceWav(outputPath, durationSec) {
  const duration = Math.max(0.02, Number(durationSec) || 0.02);
  const result = spawnSync(FFMPEG, [
    '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', duration.toFixed(3),
    '-c:a', 'pcm_s16le', outputPath
  ], { windowsHide: true });
  if (result.status !== 0 || !fs.existsSync(outputPath)) throw new Error('Không tạo được khoảng im lặng cho giọng đọc AI.');
  return outputPath;
}

function fitCueAudio(inputPath, outputPath, targetSec) {
  const target = Math.max(0.12, Number(targetSec) || 0.12);
  const sourceDuration = probeMediaDurationSec(inputPath);
  const tempo = sourceDuration > 0 ? sourceDuration / target : 1;
  // atempo đưa câu đọc về gần đúng độ dài timestamp; apad + atrim đảm bảo file cuối chính xác.
  const filter = `${atempoChain(tempo)},aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,apad,atrim=duration=${target.toFixed(3)}`;
  const result = spawnSync(FFMPEG, [
    '-y', '-i', inputPath, '-vn', '-af', filter, '-c:a', 'pcm_s16le', outputPath
  ], { windowsHide: true });
  if (result.status !== 0 || !fs.existsSync(outputPath)) throw new Error('Không căn được thời lượng một câu giọng đọc AI.');
  return outputPath;
}

function concatWavs(parts, outputPath) {
  if (!parts.length) throw new Error('Không có đoạn âm thanh để ghép giọng đọc AI.');
  const listPath = path.join(path.dirname(outputPath), 'tts-concat.txt');
  const escapeConcatPath = (value) => String(path.resolve(value)).replace(/\\/g, '/').replace(/'/g, "'\\''");
  fs.writeFileSync(listPath, parts.map((file) => `file '${escapeConcatPath(file)}'`).join('\n') + '\n', 'utf-8');
  const result = spawnSync(FFMPEG, [
    '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c:a', 'aac', '-b:a', '192k', outputPath
  ], { windowsHide: true });
  try { fs.unlinkSync(listPath); } catch (_) {}
  if (result.status !== 0 || !fs.existsSync(outputPath)) throw new Error('Không ghép được timeline giọng đọc AI.');
  return outputPath;
}

/**
 * Ghép các câu TTS đã tạo vào đúng timestamp SRT.
 * Không dùng một file TTS dài từ đầu video nữa, nên khoảng nghỉ giữa các câu được giữ đúng.
 */
function assembleTimedNarration(preparedCues, workDir, totalDurationSec) {
  const audioDir = path.join(workDir, 'tts-timeline');
  fs.mkdirSync(audioDir, { recursive: true });
  const parts = [];
  let cursor = 0;
  let partIndex = 0;
  const total = Math.max(0, Number(totalDurationSec) || 0);

  for (const cue of preparedCues) {
    if (!cue || !cue.audioPath || !fs.existsSync(cue.audioPath)) continue;
    const rawStart = Math.max(0, Number(cue.start) || 0);
    const rawEnd = Math.max(rawStart, Number(cue.end) || rawStart);
    // Nếu SRT có 2 câu chồng nhau, câu sau bắt đầu ngay khi câu trước kết thúc để tránh giọng đè lên nhau.
    const start = Math.max(cursor, rawStart);
    const end = Math.max(start, rawEnd);
    const target = end - start;
    if (target < 0.12) continue;

    const gap = start - cursor;
    if (gap > 0.015) {
      const gapFile = path.join(audioDir, `part-${String(++partIndex).padStart(4, '0')}-silence.wav`);
      makeSilenceWav(gapFile, gap);
      parts.push(gapFile);
    }

    const cueFile = path.join(audioDir, `part-${String(++partIndex).padStart(4, '0')}-voice.wav`);
    fitCueAudio(cue.audioPath, cueFile, target);
    parts.push(cueFile);
    cursor = end;
  }

  const desiredEnd = Math.max(total, cursor);
  if (desiredEnd - cursor > 0.015) {
    const tailFile = path.join(audioDir, `part-${String(++partIndex).padStart(4, '0')}-tail.wav`);
    makeSilenceWav(tailFile, desiredEnd - cursor);
    parts.push(tailFile);
  }
  if (!parts.length && desiredEnd > 0) {
    const silence = path.join(audioDir, 'part-0001-silence.wav');
    makeSilenceWav(silence, desiredEnd);
    parts.push(silence);
  }

  const outputPath = path.join(workDir, 'narration-timed.m4a');
  return concatWavs(parts, outputPath);
}

async function synthesizeTimedNarration({ srtText, voice, workDir, videoPath, append, temporaryNarration }) {
  const cues = parseSubtitleCues(srtText);
  if (!cues.length) throw new Error('Không tìm thấy timestamp phụ đề hợp lệ để đồng bộ giọng đọc AI.');

  const prepared = await mapConcurrent(cues, narrationConcurrency(), async (cue, index) => {
    if (typeof append === 'function' && (index === 0 || (index + 1) % 5 === 0 || index === cues.length - 1)) {
      append(`• TTS: đang tạo câu ${index + 1}/${cues.length}...\n`);
    }
    const tts = await ttsService.synthesizeSpeech({
      text: cue.text,
      voice: voice || 'vi-female-north',
      speed: 1,
      format: 'mp3'
    });
    if (!tts.ok || !tts.filePath) throw new Error(tts.error || `Tạo giọng đọc câu ${index + 1}/${cues.length} thất bại.`);
    if (Array.isArray(temporaryNarration)) temporaryNarration.push(tts.filePath);
    return { ...cue, audioPath: tts.filePath };
  });

  const totalDuration = probeMediaDurationSec(videoPath) || (cues[cues.length - 1] ? cues[cues.length - 1].end : 0);
  return assembleTimedNarration(prepared, workDir, totalDuration);
}

function replaceCurrent(current, next, protectedPath) {
  if (!next || !fs.existsSync(next)) throw new Error('Không tạo được file video trung gian.');
  if (current !== protectedPath && current !== next) {
    try { fs.unlinkSync(current); } catch (_) {}
  }
  return next;
}

function mixNarration(videoPath, audioPath, mode, dir) {
  const out = path.join(dir, 'narrated.mp4');
  let args;
  if (!hasAudio(videoPath) || mode === 'mute') {
    args = ['-y', '-i', videoPath, '-i', audioPath, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', out];
  } else {
    const originalVolume = mode === 'lower' ? 0.22 : 0.62;
    args = ['-y', '-i', videoPath, '-i', audioPath, '-filter_complex', `[0:a]volume=${originalVolume}[original];[1:a]volume=1.0[narration];[original][narration]amix=inputs=2:duration=longest:dropout_transition=2[mix]`, '-map', '0:v:0', '-map', '[mix]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', out];
  }
  const result = spawnSync(FFMPEG, args, { windowsHide: true });
  if (result.status !== 0 || !fs.existsSync(out)) throw new Error('Ghép giọng đọc AI vào video thất bại. Kiểm tra ffmpeg.');
  return out;
}

function parseSrtTime(value) {
  const match = String(value || '').trim().match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/);
  if (!match) return null;
  return (((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000) + Number(match[4]);
}

function formatSrtTime(ms) {
  const safe = Math.max(0, Math.round(Number(ms) || 0));
  const h = Math.floor(safe / 3600000);
  const m = Math.floor((safe % 3600000) / 60000);
  const sec = Math.floor((safe % 60000) / 1000);
  const milli = safe % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(milli).padStart(3, '0')}`;
}

function sliceSrt(input, startSec, endSec) {
  const startMs = Math.max(0, Number(startSec || 0) * 1000);
  const endMs = Math.max(startMs, Number(endSec || 0) * 1000);
  const blocks = String(input || '').replace(/\r/g, '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const output = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    const timeIndex = lines.findIndex((line) => line.includes('-->'));
    if (timeIndex < 0) continue;
    const [rawStart, rawEnd] = lines[timeIndex].split('-->').map((x) => x.trim().split(/\s+/)[0]);
    const cueStart = parseSrtTime(rawStart);
    const cueEnd = parseSrtTime(rawEnd);
    if (cueStart == null || cueEnd == null || cueEnd <= startMs || cueStart >= endMs) continue;
    const localStart = Math.max(cueStart, startMs) - startMs;
    const localEnd = Math.min(cueEnd, endMs) - startMs;
    const text = lines.slice(timeIndex + 1).join('\n').trim();
    if (!text) continue;
    output.push(`${output.length + 1}\n${formatSrtTime(localStart)} --> ${formatSrtTime(localEnd)}\n${text}`);
  }
  return output.join('\n\n');
}

function splitVideoIntoExactParts(inputPath, outDir, requestedParts, platform, durationSec) {
  fs.mkdirSync(outDir, { recursive: true });
  const safePlatform = platform === 'shorts' ? 'shorts' : platform === 'tiktok' ? 'tiktok' : 'video';
  const partCount = Math.min(300, Math.max(2, Math.round(Number(requestedParts) || 2)));
  const totalDuration = Math.max(0.1, Number(durationSec) || 0.1);
  const segmentLength = totalDuration / partCount;
  const pattern = path.join(outDir, `${safePlatform}-source-%03d.mp4`);
  for (const name of fs.readdirSync(outDir)) {
    if (new RegExp(`^${safePlatform}-source-\\d{3}\\.mp4$`, 'i').test(name)) {
      try { fs.unlinkSync(path.join(outDir, name)); } catch (_) {}
    }
  }

  // Một lần encode chia segment nhanh hơn nhiều lần gọi FFmpeg riêng lẻ.
  // Nếu bộ mã hóa không tạo đúng số phần, fallback bên dưới sẽ cắt chính xác từng phần.
  if (segmentLength >= 0.8) {
    const fast = spawnSync(FFMPEG, [
      '-y', '-i', inputPath, '-map', '0:v:0', '-map', '0:a?',
      '-c:v', 'libx264', '-preset', 'superfast', '-crf', '22',
      '-sc_threshold', '0', '-force_key_frames', `expr:gte(t,n_forced*${segmentLength.toFixed(3)})`,
      '-c:a', 'aac', '-b:a', '160k', '-reset_timestamps', '1',
      '-f', 'segment', '-segment_time', segmentLength.toFixed(3), '-segment_time_delta', '0.05',
      '-segment_start_number', '1', '-segment_format', 'mp4', pattern
    ], { windowsHide: true });
    const fastFiles = fs.readdirSync(outDir)
      .filter((name) => new RegExp(`^${safePlatform}-source-\\d{3}\\.mp4$`, 'i').test(name))
      .sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
    if (fast.status === 0 && fastFiles.length === partCount) {
      const parts = fastFiles.map((file, index) => {
        const start = segmentLength * index;
        const end = index === partCount - 1 ? totalDuration : segmentLength * (index + 1);
        return { file, path: path.join(outDir, file), start, end, durationSec: end - start };
      });
      return { parts, partCount, segmentSeconds: segmentLength, platform: safePlatform, mode: 'parts-fast' };
    }
    for (const file of fastFiles) { try { fs.unlinkSync(path.join(outDir, file)); } catch (_) {} }
  }

  const parts = [];
  for (let index = 0; index < partCount; index += 1) {
    const start = segmentLength * index;
    const end = index === partCount - 1 ? totalDuration : segmentLength * (index + 1);
    const file = `${safePlatform}-source-${String(index + 1).padStart(3, '0')}.mp4`;
    const output = path.join(outDir, file);
    const result = spawnSync(FFMPEG, [
      '-y', '-ss', start.toFixed(3), '-i', inputPath, '-t', Math.max(0.1, end - start).toFixed(3),
      '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', output
    ], { windowsHide: true });
    if (result.status !== 0 || !fs.existsSync(output)) {
      throw new Error(`Không cắt được phần ${index + 1}/${partCount}. Kiểm tra ffmpeg và dung lượng trống.`);
    }
    parts.push({ file, path: output, start, end, durationSec: end - start });
  }
  return { parts, partCount, segmentSeconds: segmentLength, platform: safePlatform, mode: 'parts' };
}

async function processVietsubJob(payload, hooks = {}) {
  const {
    jobId,
    dir,
    videoPath,
    userId,
    cost,
    durationSec,
    requestFingerprint,
    splitOn,
    splitMode = 'duration',
    splitParts = 0,
    splitSeconds,
    splitPlatform,
    rec,
    options = {}
  } = payload;

  const updateStatus = typeof hooks.updateStatus === 'function' ? hooks.updateStatus : () => {};
  const startedAt = Date.now();
  let job = {
    ...(rec || {}),
    id: jobId,
    userId,
    coinCost: cost,
    status: 'running',
    log: String((rec && rec.log) || ''),
    files: [],
    error: null,
    refunded: false,
    processingSec: 0,
    completedAt: null,
    requestFingerprint: requestFingerprint || (rec && rec.requestFingerprint) || null,
    phase: 'starting',
    workerPid: process.pid
  };

  const publish = (patch = {}) => {
    job = { ...job, ...patch };
    updateStatus(job);
  };
  const append = (message) => {
    job.log = (String(job.log || '') + String(message || '')).slice(-30000);
    publish({ log: job.log });
  };

  publish({ status: 'running', phase:'starting', startedAt: job.startedAt || new Date().toISOString(), workerPid: process.pid });

  const subStyle = {
    fontName: options.subFont || 'Arial',
    color: options.customSrtOn ? options.srtColor : options.subColor,
    fontSize: options.subSize
  };
  const srcLang = options.srcLang || 'auto';
  const safePlatform = splitPlatform === 'shorts' ? 'shorts' : splitPlatform === 'tiktok' ? 'tiktok' : 'video';
  const temporaryNarration = [];

  function replaceLocal(current, next, protectedPath) {
    if (!next || !fs.existsSync(next)) throw new Error('Không tạo được file video trung gian.');
    if (current !== protectedPath && current !== next) {
      try { fs.unlinkSync(current); } catch (_) {}
    }
    return next;
  }

  async function processOne(inputPath, workDir, customSrtContent, label) {
    fs.mkdirSync(workDir, { recursive: true });
    let current = inputPath;
    let narrationSrt = customSrtContent || '';

    if (options.flipH || options.rotate) {
      append(`• ${label}: lật/xoay video...\n`);
      const filters = [];
      if (options.flipH) filters.push('hflip');
      const normalized = ((Number(options.rotate || 0) % 360) + 360) % 360;
      if (normalized === 90) filters.push('transpose=1');
      else if (normalized === 180) filters.push('hflip,vflip');
      else if (normalized === 270) filters.push('transpose=2');
      else if (normalized) filters.push(`rotate=${normalized}*PI/180:ow=rotw(iw):oh=roth(ih)`);
      const transformed = path.join(workDir, 'transformed.mp4');
      const result = spawnSync(FFMPEG, ['-y', '-i', current, '-vf', filters.join(','), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', transformed], { windowsHide: true });
      if (result.status !== 0 || !fs.existsSync(transformed)) throw new Error(`${label}: lật/xoay video thất bại.`);
      current = replaceLocal(current, transformed, inputPath);
    }

    if (options.doVietsub) {
      const targetName = subtitle.TARGET_LANG_NAMES[options.dstLang] || options.dstLang;
      append(`• ${label}: nghe và tạo phụ đề ${targetName}...\n`);
      const result = await subtitle.makeVietsub(current, workDir, true, append, subStyle, srcLang, options.dstLang);
      narrationSrt = fs.readFileSync(result.srtPath || result.viSrtPath, 'utf-8');
      if (result.burnedPath) current = replaceLocal(current, result.burnedPath, inputPath);
    } else if (options.customSrtOn) {
      if (!narrationSrt.trim()) append(`• ${label}: không có câu phụ đề trong khoảng thời gian này.\n`);
      else {
        append(`• ${label}: gắn phụ đề SRT...\n`);
        const srtPath = path.join(workDir, 'subtitle.srt');
        fs.writeFileSync(srtPath, narrationSrt, 'utf-8');
        const burned = subtitle.burnSubtitles(current, srtPath, subStyle);
        current = replaceLocal(current, burned, inputPath);
      }
    }

    if (options.wmOn) {
      const boxes = Array.isArray(options.wmBoxes) && options.wmBoxes.length
        ? options.wmBoxes
        : [{ corner: options.wmCorner || 'br', wmX: options.wmX, wmY: options.wmY, wmW: options.wmW, wmH: options.wmH }];
      append(`• ${label}: áp dụng ${boxes.length} vùng watermark trong một lượt encode...\n`);
      const normalizedBoxes = boxes.map((box) => ({ ...box, mode: options.wmMode === 'blur' ? 'blur' : 'cover' }));
      const next = typeof videoFx.removeWatermarks === 'function'
        ? videoFx.removeWatermarks(current, normalizedBoxes)
        : normalizedBoxes.reduce((file, box) => videoFx.removeWatermark(file, box), current);
      current = replaceLocal(current, next, inputPath);
    }

    if (options.resizeOn) {
      const resizeW = parseInt(options.resizeW, 10) || 854;
      const resizeH = parseInt(options.resizeH, 10) || 480;
      const keepAR = options.keepAR !== false;
      const resizeBg = options.resizeBg === 'blur' ? 'blur' : 'black';
      const blurStrength = ['soft', 'medium', 'strong'].includes(options.bgBlurStrength) ? options.bgBlurStrength : 'medium';
      const blurZoom = options.bgBlurZoom !== false;
      append(`• ${label}: đổi khung nền ${resizeW}x${resizeH}...\n`);
      const spec = buildResizeSpec(resizeW, resizeH, keepAR, resizeBg, blurStrength, blurZoom, options.frameSubjectX, options.frameSubjectY, options.frameCropMode, options.frameLayoutMode, options.frameZoom, options.backgroundMode, options.backgroundBlurLevel, options.backgroundBlurZoomPercent, options.backgroundMode === 'image' && !!options.backgroundImagePath);
      if (!spec) throw new Error('Thiếu kích thước khung nền.');
      const resized = path.join(workDir, 'resized.mp4');
      let args;
      if (spec.kind === 'complex') {
        args = ['-y', '-i', current];
        if (spec.needsBackgroundImage) args.push('-loop', '1', '-i', options.backgroundImagePath);
        args.push('-filter_complex', spec.filter, '-map', '[v]', '-map', '0:a?');
        if (spec.needsBackgroundImage) args.push('-shortest');
        args.push('-c:v', 'libx264', '-preset', 'superfast', '-crf', '23', '-c:a', 'aac', resized);
      } else {
        args = ['-y', '-i', current, '-vf', spec.filter, '-c:v', 'libx264', '-preset', 'superfast', '-crf', '23', '-c:a', 'aac', resized];
      }
      const result = spawnSync(FFMPEG, args, { windowsHide: true });
      if (result.status !== 0 || !fs.existsSync(resized)) throw new Error(`${label}: thay đổi khung nền thất bại.`);
      current = replaceLocal(current, resized, inputPath);
    }

    if (options.ttsOn) {
      if (!narrationSrt) {
        append(`• ${label}: chép lời để tạo giọng đọc AI...\n`);
        narrationSrt = await subtitle.transcribeToSrt(current, append, srcLang);
      }
      const narrationText = subtitleToPlainText(narrationSrt);
      if (!narrationText) throw new Error(`${label}: không tìm thấy lời thoại để tạo giọng đọc AI.`);

      append(`• ${label}: tạo giọng đọc AI theo từng câu và căn đúng timestamp phụ đề...\n`);
      const narrationPath = await synthesizeTimedNarration({
        srtText: narrationSrt,
        voice: options.ttsVoice || 'vi-female-north',
        workDir,
        videoPath: current,
        append,
        temporaryNarration
      });
      const narrated = mixNarration(current, narrationPath, ['mute', 'mix', 'lower'].includes(options.origAudio) ? options.origAudio : 'mute', workDir);
      current = replaceLocal(current, narrated, inputPath);
    }

    return { current, narrationSrt };
  }

  try {
    const recoveredOutputs = recoverCompletedExport(dir, { splitOn, splitMode, splitParts, durationSec, splitSeconds, splitPlatform, options });
    if (recoveredOutputs) {
      const files = listOutputs(dir);
      publish({ files, status:'done', phase:'done', progress:100, exportRecovered:true, exportCheckpoint:{ complete:true, files:recoveredOutputs }, completedAt:new Date().toISOString() });
      append('\n✅ Phục hồi sau gián đoạn: kết quả export hợp lệ đã có sẵn, không render/trừ Coin lại.\n');
      try { if (videoPath && fs.existsSync(videoPath)) fs.unlinkSync(videoPath); } catch (_) {}
      return job;
    }
    if (!videoPath || !fs.existsSync(videoPath)) throw new Error('File video nguồn không còn tồn tại.');

    let preparedSource = videoPath;
    let preparedDuration = Number(durationSec || 0);
    let originalOffset = 0;

    if (options.hasTrim) {
      append(`• Cắt nhanh khoảng đã chọn trước khi xử lý (${Number(options.trimStart).toFixed(1)}s → ${Number(options.trimEnd).toFixed(1)}s)...\n`);
      // Ưu tiên stream-copy: không encode lại toàn video. videoFx tự fallback sang encode nếu container/keyframe không phù hợp.
      const trimmed = videoFx.trimVideo(preparedSource, {
        start: Number(options.trimStart) || 0,
        end: Number(options.trimEnd),
        fast: true
      });
      if (!trimmed || !fs.existsSync(trimmed)) throw new Error('Cắt video thất bại. Kiểm tra ffmpeg.');
      preparedSource = trimmed;
      preparedDuration = Math.max(0.1, Number(options.trimEnd) - Number(options.trimStart));
      originalOffset = Number(options.trimStart) || 0;
    }

    const preSplit = splitOn && splitMode === 'parts' && Number(splitParts) >= 2;

    if (preSplit) {
      const partCount = Math.min(300, Math.max(2, Math.round(Number(splitParts))));
      append(`• Video sẽ được cắt trước thành đúng ${partCount} phần, sau đó mới nghe, dịch và ghép hiệu ứng.\n`);
      const rawDir = path.join(dir, 'source-parts');
      const splitResult = splitVideoIntoExactParts(preparedSource, rawDir, partCount, splitPlatform, preparedDuration);
      const completedFiles = [];

      for (let index = 0; index < splitResult.parts.length; index += 1) {
        const part = splitResult.parts[index];
        const number = String(index + 1).padStart(3, '0');
        const label = `Phần ${index + 1}/${splitResult.partCount}`;
        append(`\n${label} — ${Math.round(part.durationSec)} giây\n`);
        const workDir = path.join(dir, `work-${number}`);
        const partSrt = options.customSrtOn
          ? sliceSrt(options.customSrt || '', originalOffset + part.start, originalOffset + part.end)
          : '';
        const outputName = `${safePlatform}-part-${number}.mp4`;
        const outputPath = path.join(dir, outputName);
        if (isValidVideo(outputPath)) {
          append(`• ${label}: đã có bản export hợp lệ từ lần chạy trước, bỏ qua render lại.\n`);
          completedFiles.push(outputName);
          publish({ phase:'exporting', exportCheckpoint:{ mode:'parts', completedFiles:[...completedFiles], partCount:splitResult.partCount } });
          continue;
        }
        const result = await processOne(part.path, workDir, partSrt, label);
        publish({ phase:'exporting', exportCheckpoint:{ mode:'parts', current:outputName, completedFiles:[...completedFiles], partCount:splitResult.partCount } });
        atomicPublishVideo(result.current, outputPath);
        completedFiles.push(outputName);

        const srtCandidates = fs.readdirSync(workDir).filter((name) => /\.srt$/i.test(name)).sort();
        if (srtCandidates.length) {
          try { fs.copyFileSync(path.join(workDir, srtCandidates[srtCandidates.length - 1]), path.join(dir, `${safePlatform}-part-${number}.srt`)); } catch (_) {}
        }
        publish({
          splitInfo: { files: completedFiles, partCount: splitResult.partCount, segmentSeconds: splitResult.segmentSeconds, platform: safePlatform, mode: 'parts' },
          files: listOutputs(dir),
          progress: Math.round(((index + 1) / splitResult.partCount) * 100)
        });
        try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
      }
      publish({ splitInfo: { files: completedFiles, partCount: splitResult.partCount, segmentSeconds: splitResult.segmentSeconds, platform: safePlatform, mode: 'parts' } });
      try { fs.rmSync(rawDir, { recursive: true, force: true }); } catch (_) {}
    } else {
      const workDir = path.join(dir, 'work-main');
      const processed = await processOne(preparedSource, workDir, options.customSrt || '', 'Video');
      if (splitOn) {
        const estimatedParts = Math.max(1, Math.ceil(preparedDuration / splitSeconds));
        append(`• Chia kết quả thành khoảng ${estimatedParts} phần, tối đa ${splitSeconds} giây/phần...\n`);
        const exportStage = path.join(dir, '.exporting');
        try { fs.rmSync(exportStage,{recursive:true,force:true}); } catch (_) {}
        fs.mkdirSync(exportStage,{recursive:true});
        publish({ phase:'exporting', exportCheckpoint:{ mode:'duration', expectedParts:estimatedParts } });
        const splitResult = splitProcessedVideo(processed.current, exportStage, splitSeconds, splitPlatform);
        const published=[];
        for (const name of splitResult.files) {
          atomicPublishVideo(path.join(exportStage,name), path.join(dir,name));
          published.push(name);
          publish({ phase:'exporting', exportCheckpoint:{ mode:'duration', completedFiles:[...published], partCount:splitResult.files.length } });
        }
        try { fs.rmSync(exportStage,{recursive:true,force:true}); } catch (_) {}
        publish({ splitInfo: { ...splitResult, files:published, mode: 'duration', partCount: published.length } });
      } else {
        publish({ phase:'exporting', exportCheckpoint:{ mode:'single', target:'output.mp4', complete:false } });
        atomicPublishVideo(processed.current, path.join(dir, 'output.mp4'));
        publish({ phase:'exported', exportCheckpoint:{ mode:'single', target:'output.mp4', complete:true } });
      }
      const srtCandidates = fs.readdirSync(workDir).filter((name) => /\.srt$/i.test(name));
      for (const name of srtCandidates) {
        try { fs.copyFileSync(path.join(workDir, name), path.join(dir, name)); } catch (_) {}
      }
      try { fs.rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
    }

    const files = listOutputs(dir);
    if (!files.some((file) => /\.mp4$/i.test(file.name))) throw new Error('Không tạo được video kết quả.');
    publish({ files, status: 'done', phase:'done', progress: 100, exportCheckpoint:{ ...(job.exportCheckpoint||{}), complete:true }, completedAt: new Date().toISOString() });
    append(splitOn ? '\n✅ Hoàn tất! Tất cả phần video đã sẵn sàng.\n' : '\n✅ Hoàn tất! Video đã sẵn sàng.\n');
    try { if (preparedSource !== videoPath && fs.existsSync(preparedSource)) fs.unlinkSync(preparedSource); } catch (_) {}
    try { if (fs.existsSync(videoPath)) fs.unlinkSync(videoPath); } catch (_) {}
  } catch (error) {
    const raw = error && error.message ? error.message : String(error);
    append('\n[chi tiết kỹ thuật] ' + raw + '\n');
    const publicError = friendlyError(raw);
    const refunded = refundJob(userId, jobId, cost, publicError);
    publish({ status: 'failed', phase:'failed', error: publicError, refunded: !!refunded.ok, completedAt: new Date().toISOString() });
    append('❌ ' + publicError + '\n');
  } finally {
    for (const file of temporaryNarration) { try { fs.unlinkSync(file); } catch (_) {} }
    const processingSec = Math.round((Date.now() - startedAt) / 1000);
    publish({ processingSec, workerPid: null });
    persist({
      ...(rec || {}),
      id: jobId,
      userId,
      status: job.status,
      log: job.log || '',
      files: job.files || [],
      splitInfo: job.splitInfo || null,
      error: job.error || null,
      refunded: !!job.refunded,
      processingSec,
      phase: job.phase || null,
      requestFingerprint: job.requestFingerprint || requestFingerprint || (rec && rec.requestFingerprint) || null,
      exportRecovered: !!job.exportRecovered,
      exportCheckpoint: job.exportCheckpoint || null,
      completedAt: job.completedAt || new Date().toISOString(),
      background: true
    });
  }

  return job;
}

module.exports = {
  processVietsubJob,
  _test: {
    parseSubtitleCues,
    probeMediaDurationSec,
    atempoChain,
    fitCueAudio,
    assembleTimedNarration,
    isValidVideo,
    cleanupPartialExports,
    atomicPublishVideo,
    expectedSplitOutputs,
    recoverCompletedExport
  }
};
