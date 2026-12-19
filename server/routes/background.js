const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { spawn, spawnSync } = require('child_process');
const { OUTPUTS_DIR, DATA_ROOT, resolvePublicUrlPath } = require('../storage');
const downloaderTools = require('../services/downloader-tools');
const { allowedFile, validateUploadedFile } = require('../services/upload-security');
const mediaJobs = require('../services/media-jobs');
const mediaQueue = require('../services/media-task-queue');
const { fingerprint } = require('../services/media-fingerprint');
const resumableUpload = require('../services/resumable-upload');

const router = express.Router();
function requesterId(req) { return req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.query.userId || req.body?.userId || 'demo_user').trim() : ''); }
function killPid(pid) { try { if (Number(pid) > 0) process.kill(Number(pid), 'SIGTERM'); return true; } catch (_) { return false; } }
const jobs = new Map();
const FFMPEG = downloaderTools.FFMPEG;
const FFPROBE = (() => {
  const configured = String(process.env.FFPROBE_PATH || '').trim();
  if (configured) return configured;
  if (FFMPEG && FFMPEG !== 'ffmpeg') {
    const candidate = path.join(path.dirname(FFMPEG), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'ffprobe';
})();

const ASPECT_SIZES = {
  '9:16': [1080, 1920],
  '1:1': [1080, 1080],
  '4:5': [1080, 1350],
  '16:9': [1920, 1080]
};

const uploadDir = path.join(DATA_ROOT, 'background-uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: Math.max(10, Number(process.env.MAX_UPLOAD_MB || 2048)) * 1024 * 1024, files: 2 },
  fileFilter(req, file, cb) {
    const kinds = file.fieldname === 'backgroundImage' ? ['image'] : ['video'];
    if (allowedFile(file, kinds)) return cb(null, true);
    cb(new Error(file.fieldname === 'backgroundImage' ? 'Nền ảnh chỉ nhận file ảnh.' : 'Video nguồn chỉ nhận file video.'));
  }
});

function asBool(value, fallback = false) {
  if (value == null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}
function clamp(value, min, max) {
  const number = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(number) ? number : min));
}
function safeMode(value) {
  return ['blur', 'dark', 'gradient', 'image', 'studio'].includes(value) ? value : 'blur';
}
function safeAspect(value) {
  return Object.prototype.hasOwnProperty.call(ASPECT_SIZES, value) ? value : '9:16';
}
function safeLayout(value) {
  return value === 'fill' ? 'fill' : 'fit';
}
function requestFile(req, field) {
  const files = req.files && req.files[field];
  return Array.isArray(files) && files.length ? files[0] : null;
}
function probeDuration(file) {
  try {
    const result = spawnSync(FFPROBE, [
      '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file
    ], { encoding: 'utf8', timeout: 12000, windowsHide: true });
    const duration = Number(String(result.stdout || '').trim());
    return Number.isFinite(duration) && duration > 0 ? duration : 0;
  } catch (_) { return 0; }
}
function parseProgressTime(value) {
  const match = String(value || '').match(/^(\d+):(\d+):(\d+(?:\.\d+)?)$/);
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}
function sourceFromRequest(req, ownerId) {
  const videoFile = requestFile(req, 'video');
  if (videoFile && fs.existsSync(videoFile.path)) return { path: videoFile.path, uploaded: true };
  const shared = resumableUpload.resolve(ownerId, req.body.sourceRef);
  if (shared) return shared;
  const sourceUrl = String(req.body.sourceUrl || '').trim();
  if (!sourceUrl || !sourceUrl.startsWith('/')) throw new Error('Chưa chọn video nguồn.');
  const resolved = resolvePublicUrlPath(sourceUrl);
  if (!fs.existsSync(resolved)) throw new Error('Video nguồn không còn tồn tại.');
  return { path: resolved, uploaded: false };
}
function cleanupFile(file) {
  if (!file || !file.path || file.shared) return;
  try { fs.unlinkSync(file.path); } catch (_) {}
}
function cleanupInput(source, backgroundImage) {
  if (source && source.uploaded) {
    try { fs.unlinkSync(source.path); } catch (_) {}
  }
  cleanupFile(backgroundImage);
}
function buildFilter(settings, useImageBackground = false) {
  const [width, height] = ASPECT_SIZES[settings.aspect];
  const focusX = clamp(settings.subjectX, 0, 100) / 100;
  const focusY = clamp(settings.subjectY, 0, 100) / 100;
  const layoutMode = safeLayout(settings.layoutMode);
  const zoomMin = 40;
  const zoomMax = 180;
  const zoom = clamp(settings.zoom, zoomMin, zoomMax) / 100;
  const blurValue = clamp(settings.blurLevel, 2, 40);
  const radius = Math.max(3, Math.round(blurValue * 1.2));
  const power = Math.max(2, Math.round(blurValue / 2.8));
  const bgZoom = clamp(settings.blurZoomPercent, 100, 150) / 100;
  const bgWidth = Math.ceil(width * bgZoom / 2) * 2;
  const bgHeight = Math.ceil(height * bgZoom / 2) * 2;

  // Nền Blur luôn căn giữa và chạy đồng bộ theo video nguồn.
  // Vị trí X/Y chỉ tác động lên video chính, không kéo nền chạy theo.
  let backgroundChain;
  if (useImageBackground) {
    backgroundChain = `[1:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1[bg]`;
  } else if (settings.mode === 'gradient') {
    backgroundChain = `[0:v]scale=${bgWidth}:${bgHeight}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height}:(iw-ow)/2:(ih-oh)/2,` +
      `boxblur=${Math.max(14, radius)}:${power},hue=h=20:s=1.5,eq=brightness=-0.14:contrast=1.08:saturation=1.42[bg]`;
  } else if (settings.mode === 'studio') {
    backgroundChain = `[0:v]scale=${bgWidth}:${bgHeight}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height}:(iw-ow)/2:(ih-oh)/2,` +
      `boxblur=${Math.max(12, radius - 2)}:${power},eq=brightness=-0.35:contrast=1.2:saturation=.64[bg]`;
  } else if (settings.mode === 'dark') {
    backgroundChain = `[0:v]scale=${bgWidth}:${bgHeight}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height}:(iw-ow)/2:(ih-oh)/2,` +
      `boxblur=${Math.max(10, radius)}:${power},eq=brightness=-0.64:contrast=1.08:saturation=.7[bg]`;
  } else {
    backgroundChain = `[0:v]scale=${bgWidth}:${bgHeight}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height}:(iw-ow)/2:(ih-oh)/2,` +
      `boxblur=${radius}:${power},eq=brightness=-0.1:contrast=1.04:saturation=.96[bg]`;
  }

  // Hai chế độ dùng cùng Zoom nhưng khác ý nghĩa vị trí:
  // - fit: X/Y là điểm chủ thể dùng để crop.
  // - fill: X/Y là vị trí của toàn bộ video trên canvas.
  let fitWidth = Math.max(2, Math.ceil(width * zoom / 2) * 2);
  let fitHeight = Math.max(2, Math.ceil((fitWidth * 9 / 16) / 2) * 2);
  const maxFitHeight = height * .92 * zoom;
  if (fitHeight > maxFitHeight) {
    fitHeight = Math.max(2, Math.ceil(maxFitHeight / 2) * 2);
    fitWidth = Math.max(2, Math.ceil((fitHeight * 16 / 9) / 2) * 2);
  }

  if (layoutMode === 'fill') {
    // Giữ nguyên video: contain trực tiếp theo canvas, sau đó Zoom bằng scale2ref.
    // Overlay theo focusX/Y nên kéo trái/phải ổn định với mọi tỉ lệ nguồn.
    const maxW = Math.max(2, Math.ceil(width * .92 * zoom / 2) * 2);
    const maxH = Math.max(2, Math.ceil(height * .92 * zoom / 2) * 2);
    const overlayX = `(W-w)*${focusX.toFixed(4)}`;
    const overlayY = `(H-h)*${focusY.toFixed(4)}`;
    return [
      backgroundChain,
      `[0:v]scale=${maxW}:${maxH}:force_original_aspect_ratio=decrease,setsar=1[fg]`,
      `[bg][fg]overlay=x='${overlayX}':y='${overlayY}':shortest=1,format=yuv420p[v]`
    ].join(';');
  }

  // Video ngang ở giữa: hộp 16:9 luôn đứng giữa. X/Y chỉ chọn điểm chủ thể
  // trong nguồn để crop nên không còn hiện tượng kéo cả hộp rồi vẫn lệch người.
  const cropX = `(iw-ow)*${focusX.toFixed(4)}`;
  const cropY = `(ih-oh)*${focusY.toFixed(4)}`;
  return [
    backgroundChain,
    `[0:v]scale=${fitWidth}:${fitHeight}:force_original_aspect_ratio=increase,` +
      `crop=${fitWidth}:${fitHeight}:${cropX}:${cropY},setsar=1[fg]`,
    `[bg][fg]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1,format=yuv420p[v]`
  ].join(';');
}

function publicOutputUrl(jobId) {
  return `/outputs/background_${jobId}/output.mp4`;
}

function runBackgroundJob({ job, ownerId, source, backgroundImage, outputPath, args }) {
  return new Promise((resolve) => {
    job.status = 'running';
    job.progress = Math.max(2, Number(job.progress) || 0);
    if (ownerId) mediaJobs.update(job.id, { status:'running', progress:job.progress, queuePosition:null });
    const child = spawn(FFMPEG, args, { windowsHide: true });
    job.pid = child.pid;
    let persistedProgress = job.progress;
    let stderr = '';
    let stdoutBuffer = '';
    let settled = false;
    const finish = () => { if (!settled) { settled = true; job.pid = null; cleanupInput(source, backgroundImage); resolve(); } };
    child.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString();
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() || '';
      for (const line of lines) {
        const [key, value] = line.split('=');
        if (key === 'out_time' && job.duration > 0) {
          job.progress = Math.min(99, Math.max(job.progress, Math.round(parseProgressTime(value) / job.duration * 100)));
          if (ownerId && job.progress >= persistedProgress + 5) {
            persistedProgress = job.progress;
            mediaJobs.update(job.id, { status:'running', progress:job.progress });
          }
        }
        if (key === 'progress' && value === 'end') job.progress = 100;
      }
    });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); if (stderr.length > 10000) stderr = stderr.slice(-10000); });
    child.on('error', (error) => {
      if (job.status === 'cancelled') return finish();
      job.status = 'failed';
      job.error = error && error.code === 'ENOENT' ? 'Không tìm thấy FFmpeg. Hãy cài FFmpeg rồi khởi động lại web.' : (error.message || 'Không thể chạy FFmpeg.');
      if (ownerId) mediaJobs.update(job.id, { status:'failed', error:job.error, progress:job.progress });
      finish();
    });
    child.on('close', (code) => {
      if (settled) return;
      if (job.status === 'cancelled') return finish();
      if (code === 0 && fs.existsSync(outputPath)) {
        job.status = 'done'; job.progress = 100; job.outputUrl = publicOutputUrl(job.id); job.completedAt = new Date().toISOString();
        if (ownerId) mediaJobs.update(job.id, { status:'done', progress:100, outputUrl:job.outputUrl });
      } else if (job.status !== 'failed') {
        job.status = 'failed';
        job.error = `Xuất video thất bại${code != null ? ` (mã ${code})` : ''}. ${stderr.slice(-1400)}`.trim();
        if (ownerId) mediaJobs.update(job.id, { status:'failed', error:job.error, progress:job.progress });
      }
      finish();
    });
  });
}

router.post('/export', upload.fields([
  { name: 'video', maxCount: 1 },
  { name: 'backgroundImage', maxCount: 1 }
]), (req, res) => {
  let source;
  const ownerId = req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.body.userId || 'demo_user').trim() : '');
  let backgroundImage = requestFile(req, 'backgroundImage');
  if (!backgroundImage && req.body.backgroundRef) { const sharedBg=resumableUpload.resolve(ownerId, req.body.backgroundRef); if(sharedBg) backgroundImage={path:sharedBg.path,uploaded:false,shared:true}; }
  try {
    const uploadedVideo = requestFile(req, 'video');
    if (uploadedVideo && !validateUploadedFile(uploadedVideo, ['video'])) throw new Error('Video nguồn không khớp định dạng thực tế.');
    if (backgroundImage && !validateUploadedFile(backgroundImage, ['image'])) throw new Error('Ảnh nền không khớp định dạng thực tế.');
    source = sourceFromRequest(req, ownerId);
  } catch (error) {
    cleanupFile(requestFile(req, 'video'));
    cleanupFile(backgroundImage);
    return res.status(400).json({ success: false, error: error.message || 'Video nguồn không hợp lệ.' });
  }

  const settings = {
    mode: safeMode(req.body.mode),
    aspect: safeAspect(req.body.aspect),
    layoutMode: safeLayout(req.body.layoutMode),
    blurLevel: clamp(req.body.blurLevel, 2, 40),
    blurZoomPercent: clamp(req.body.blurZoomPercent || (asBool(req.body.blurZoom, true) ? 115 : 100), 100, 150),
    zoom: clamp(req.body.zoom, 40, 180),
    subjectX: clamp(req.body.subjectX, 0, 100),
    subjectY: clamp(req.body.subjectY, 0, 100)
  };
  if (settings.mode === 'image' && !backgroundImage) settings.mode = 'blur';
  const dedupeKey = fingerprint('background',[source.path, backgroundImage?.path].filter(Boolean),settings);

  const jobId = crypto.randomBytes(8).toString('hex');
  const outputDir = path.join(OUTPUTS_DIR, `background_${jobId}`);
  const outputPath = path.join(outputDir, 'output.mp4');
  fs.mkdirSync(outputDir, { recursive: true });

  const duration = probeDuration(source.path);
  const job = {
    id: jobId,
    ownerId,
    status: 'queued',
    progress: 0,
    duration,
    outputUrl: null,
    error: null,
    createdAt: new Date().toISOString(),
    settings
  };
  jobs.set(jobId, job);
  if (ownerId) mediaJobs.create({ ownerId, sourceId: jobId, kind: 'background', title: `Khung nền · ${settings.aspect}`, status: 'queued', progress: 0, settings, priority:'normal' });

  const useImageBackground = settings.mode === 'image' && !!backgroundImage;
  const args = ['-y', '-i', source.path];
  if (useImageBackground) args.push('-loop', '1', '-i', backgroundImage.path);
  args.push('-filter_complex', buildFilter(settings, useImageBackground), '-map', '[v]', '-map', '0:a?');
  if (useImageBackground) args.push('-shortest');
  args.push(
    '-c:v', 'libx264', '-preset', 'superfast', '-crf', '22',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
    '-progress', 'pipe:1', '-nostats', outputPath
  );

  const queued = mediaQueue.enqueue({ id:jobId, ownerId, kind:'background', priority:'normal', dedupeKey, run:() => runBackgroundJob({ job, ownerId, source, backgroundImage, outputPath, args }), onDedupeComplete:(result)=>{job.status=result.status;job.progress=result.progress||0;job.outputUrl=result.outputUrl||null;job.error=result.error||null;job.completedAt=new Date().toISOString();}, onTimeout:() => { job.status='failed'; job.error='Xuất khung nền vượt quá thời gian xử lý cho phép.'; if(job.pid) killPid(job.pid); if(ownerId) mediaJobs.update(job.id,{status:'failed',error:job.error,progress:job.progress}); } });
  if (!queued.ok) {
    jobs.delete(jobId); cleanupInput(source, backgroundImage);
    if (ownerId) mediaJobs.update(jobId,{status:'failed',error:queued.error,progress:0});
    return res.status(503).json({success:false,error:queued.error});
  }
  if(queued.deduped) cleanupInput(source, backgroundImage);
  res.status(202).json({ success:true, jobId, status:queued.cached?'done':'queued', queuePosition:queued.position, deduped:!!queued.deduped, cacheHit:!!queued.cached, duplicateOf:queued.duplicateOf||null });

});


router.post('/jobs/:jobId/cancel', (req, res) => {
  const key = String(req.params.jobId || '').trim();
  const userId = requesterId(req);
  if (!userId) return res.status(401).json({ success:false, error:'Bạn cần đăng nhập.' });
  const local = jobs.get(key), saved = mediaJobs.getForOwner(key, userId);
  if (local && local.ownerId && String(local.ownerId) !== String(userId)) return res.status(403).json({ success:false, error:'Không có quyền hủy tác vụ này.' });
  if (!local && (!saved || saved.kind !== 'background')) return res.status(404).json({ success:false, error:'Không tìm thấy tác vụ khung nền.' });
  const current = local || saved;
  if (['done','failed','cancelled'].includes(current.status)) return res.json({ success:true, job:current });
  mediaQueue.cancelQueued(key);
  if (local) { local.status='cancelled'; local.error=null; local.completedAt=new Date().toISOString(); if (local.pid) killPid(local.pid); }
  const updated = mediaJobs.update(key, { status:'cancelled', error:null, cancelledAt:new Date().toISOString() });
  res.json({ success:true, job:local || updated });
});

router.get('/jobs/:jobId', (req, res) => {
  const key = String(req.params.jobId || '');
  const job = jobs.get(key);
  if (job) { const uid=requesterId(req); if(job.ownerId&&String(job.ownerId)!==String(uid)) return res.status(403).json({success:false,error:'Không có quyền xem tác vụ này.'}); }
  if (!job) {
    const ownerId = req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.query.userId || 'demo_user') : '');
    const saved = ownerId ? mediaJobs.getForOwner(key, ownerId) : null;
    if (saved && saved.kind === 'background') return res.json({ success: true, ...saved });
  }
  if (!job) return res.status(404).json({ success: false, error: 'Không tìm thấy tác vụ xuất video.' });
  res.json({ success: true, ...job, queuePosition:mediaQueue.position(job.id), priority:'normal', pid: undefined });
});

module.exports = router;
