const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const env = (k, fallback = '') => String(process.env[k] || fallback || '').trim();
const FFMPEG = env('FFMPEG_PATH', 'ffmpeg');
const FFPROBE = env('FFPROBE_PATH', 'ffprobe');

function isConfigured() {
  return !!env('OPENAI_API_KEY');
}

function requireKey() {
  const key = env('OPENAI_API_KEY');
  if (!key) throw new Error('Chưa cấu hình OPENAI_API_KEY trong file .env.');
  return key;
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch (_) { data = { raw: text }; }
  if (!res.ok) throw new Error(data?.error?.message || data?.message || `OpenAI HTTP ${res.status}`);
  return data;
}

async function responsesJson({ prompt, images = [], schema, schemaName = 'qtb_result', model, system, imageDetail = 'low', signal, maxOutputTokens, store }) {
  const key = requireKey();
  const content = [{ type: 'input_text', text: String(prompt || '') }];
  for (const image of images) {
    if (!image) continue;
    if (/^data:image\//i.test(image) || /^https?:\/\//i.test(image)) {
      content.push({ type: 'input_image', image_url: image, detail: ['low','high','auto'].includes(imageDetail) ? imageDetail : 'low' });
    }
  }
  const body = {
    model: model || env('OPENAI_TEXT_MODEL', 'gpt-5.6'),
    input: [...(system ? [{ role: 'system', content: String(system) }] : []), { role: 'user', content }],
  };
  if (Number.isInteger(maxOutputTokens) && maxOutputTokens >= 256 && maxOutputTokens <= 12000) body.max_output_tokens = maxOutputTokens;
  if (typeof store === 'boolean') body.store = store;
  if (schema) {
    body.text = {
      format: {
        type: 'json_schema',
        name: schemaName,
        schema,
        strict: true,
      },
    };
  }
  const data = await fetchJson('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    ...(signal ? { signal } : {}),
  });
  if (data.status === 'incomplete' || data.status === 'failed') throw new Error('AI chưa hoàn tất phản hồi. Không có kết quả được xác nhận.');
  let outputText = String(data.output_text || '').trim();
  if (!outputText && Array.isArray(data.output)) {
    outputText = data.output.flatMap(x => Array.isArray(x.content) ? x.content : [])
      .map(x => x.text || x.output_text || '').filter(Boolean).join('\n').trim();
  }
  if (!schema) return { text: outputText, raw: data };
  try { return { json: JSON.parse(outputText), text: outputText, raw: data }; }
  catch (_) { throw new Error('OpenAI trả về JSON không hợp lệ cho tác vụ phân tích.'); }
}

async function translateSrtChunk(srtText, targetName) {
  const key = requireKey();
  const system = `Bạn là dịch giả phụ đề. Dịch toàn bộ lời thoại sang ${targetName} tự nhiên. TUYỆT ĐỐI giữ nguyên định dạng SRT: số thứ tự và tất cả dòng thời gian. Chỉ dịch phần chữ. Trả về đúng SRT, không thêm giải thích.`;
  const data = await fetchJson('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: env('OPENAI_TEXT_MODEL', 'gpt-5.6'),
      input: [
        { role: 'system', content: system },
        { role: 'user', content: String(srtText || '') },
      ],
    }),
  });
  let out = String(data.output_text || '').replace(/```(?:srt)?/gi, '').trim();
  if (!out && Array.isArray(data.output)) {
    out = data.output.flatMap(x => Array.isArray(x.content) ? x.content : []).map(x => x.text || '').filter(Boolean).join('\n').replace(/```(?:srt)?/gi, '').trim();
  }
  if (!out) throw new Error('OpenAI không trả về bản dịch phụ đề.');
  return out;
}

async function transcribeAudioTimed(audioPath, { language = '', prompt = '', wordTimestamps = false } = {}) {
  const key = requireKey();
  const buf = fs.readFileSync(audioPath);
  if (buf.length > 25 * 1024 * 1024) throw new Error('File audio vượt giới hạn 25MB cho một request transcription.');
  const form = new FormData();
  form.append('file', new Blob([buf]), path.basename(audioPath));
  form.append('model', env('OPENAI_TIMESTAMP_MODEL', 'whisper-1'));
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');
  if(wordTimestamps)form.append('timestamp_granularities[]', 'word');
  if (language && language !== 'auto') form.append('language', language);
  if (prompt) form.append('prompt', String(prompt).slice(0, 900));
  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal:AbortSignal.timeout(180000),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (_) { data = { raw: text }; }
  if (!res.ok) throw new Error(data?.error?.message || `OpenAI transcription HTTP ${res.status}`);
  return data;
}

function probeDuration(filePath) {
  const r = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath], { encoding: 'utf8', windowsHide: true });
  const n = Number(String(r.stdout || '').trim());
  return r.status === 0 && Number.isFinite(n) ? n : 0;
}

function extractAudio(videoPath, outputPath, { start = null, duration = null } = {}) {
  const args = ['-y'];
  if (Number.isFinite(start)) args.push('-ss', Number(start).toFixed(3));
  args.push('-i', videoPath);
  if (Number.isFinite(duration)) args.push('-t', Number(duration).toFixed(3));
  args.push('-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k', outputPath);
  const r = spawnSync(FFMPEG, args, { windowsHide: true, encoding: 'utf8' });
  if (r.status !== 0 || !fs.existsSync(outputPath)) throw new Error('Không trích được audio bằng ffmpeg.');
  return outputPath;
}

async function transcribeVideoTimed(videoPath, workDir, { language = '' } = {}) {
  fs.mkdirSync(workDir, { recursive: true });
  const total = probeDuration(videoPath);
  const chunkSec = 900;
  const chunks = [];
  if (!total || total <= chunkSec) {
    const audio = path.join(workDir, 'audio.mp3');
    extractAudio(videoPath, audio);
    chunks.push({ start: 0, audio });
  } else {
    for (let start = 0, i = 0; start < total; start += chunkSec, i += 1) {
      const audio = path.join(workDir, `audio-${String(i + 1).padStart(3, '0')}.mp3`);
      extractAudio(videoPath, audio, { start, duration: Math.min(chunkSec, total - start) });
      chunks.push({ start, audio });
    }
  }
  const segments = [];
  const texts = [];
  for (const chunk of chunks) {
    const data = await transcribeAudioTimed(chunk.audio, { language });
    if (data.text) texts.push(String(data.text));
    for (const seg of Array.isArray(data.segments) ? data.segments : []) {
      const start = Number(seg.start || 0) + chunk.start;
      const end = Number(seg.end || start) + chunk.start;
      segments.push({ start, end, text: String(seg.text || '').trim() });
    }
  }
  return { text: texts.join(' ').replace(/\s+/g, ' ').trim(), segments, duration: total };
}

function extractFrames(videoPath, workDir, { count = 8, width = 640 } = {}) {
  fs.mkdirSync(workDir, { recursive: true });
  const duration = probeDuration(videoPath);
  if (!duration) return [];
  const frames = [];
  for (let i = 0; i < count; i += 1) {
    const t = Math.min(Math.max(0, duration - 0.05), ((i + 0.5) / count) * duration);
    const out = path.join(workDir, `frame-${String(i + 1).padStart(2, '0')}.jpg`);
    const r = spawnSync(FFMPEG, ['-y', '-ss', t.toFixed(3), '-i', videoPath, '-frames:v', '1', '-vf', `scale='min(${width},iw)':-2`, '-q:v', '4', out], { windowsHide: true });
    if (r.status === 0 && fs.existsSync(out)) frames.push({ time: t, path: out });
  }
  return frames;
}

function imagePathToDataUrl(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
}

async function synthesizeSpeech({ text, voice = 'coral', instructions = '', format = 'mp3', signal }) {
  const key = requireKey();
  const body = {
    model: env('OPENAI_TTS_MODEL', 'gpt-4o-mini-tts'),
    voice,
    input: String(text || ''),
    response_format: format === 'wav' ? 'wav' : 'mp3',
  };
  if (instructions) body.instructions = instructions;
  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    ...(signal ? { signal } : {}),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = errText;
    try { msg = JSON.parse(errText)?.error?.message || errText; } catch (_) {}
    throw new Error(msg || `OpenAI TTS HTTP ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

module.exports = {
  isConfigured,
  responsesJson,
  translateSrtChunk,
  transcribeAudioTimed,
  transcribeVideoTimed,
  extractFrames,
  imagePathToDataUrl,
  synthesizeSpeech,
  probeDuration,
};
