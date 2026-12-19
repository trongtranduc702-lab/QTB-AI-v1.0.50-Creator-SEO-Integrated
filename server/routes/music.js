const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { spawnSync } = require('child_process');
const { DATA_ROOT, OUTPUTS_DIR, resolvePublicUrlPath } = require('../storage');
const downloaderTools = require('../services/downloader-tools');
const { validateUploadedFile } = require('../services/upload-security');
const mediaJobs = require('../services/media-jobs');
const mediaQueue = require('../services/media-task-queue');
const { runFfmpeg } = require('../services/ffmpeg-progress');
const { fingerprint } = require('../services/media-fingerprint');
const resumableUpload = require('../services/resumable-upload');
const requestBilling=require('../services/request-billing');
const servicePricing=require('../services/service-pricing');

const router = express.Router();
const jobs = new Map();
const FFMPEG = downloaderTools.FFMPEG || 'ffmpeg';
const FFPROBE = (() => {
  const configured = String(process.env.FFPROBE_PATH || '').trim();
  if (configured) return configured;
  if (FFMPEG && FFMPEG !== 'ffmpeg') {
    const candidate = path.join(path.dirname(FFMPEG), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'ffprobe';
})();

const uploadDir = path.join(DATA_ROOT, 'music-uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: Math.max(50, Number(process.env.MAX_MUSIC_UPLOAD_MB || 1024)) * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const type = String(file.mimetype || '').toLowerCase();
    if (type.startsWith('audio/') || type.startsWith('video/') || /\.(mp3|m4a|aac|wav|ogg|opus|flac|mp4|mov|mkv|webm)$/i.test(file.originalname || '')) return cb(null, true);
    cb(new Error('Chỉ hỗ trợ file âm thanh hoặc video.'));
  }
});

function clamp(value, min, max, fallback) {
  const n = Number(value);
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : fallback));
}
function probeDuration(file) {
  try {
    const r = spawnSync(FFPROBE, ['-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',file], { encoding:'utf8', timeout:12000, windowsHide:true });
    const n = Number(String(r.stdout || '').trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (_) { return 0; }
}
function hasAudio(file) {
  try {
    const r = spawnSync(FFPROBE, ['-v','error','-select_streams','a:0','-show_entries','stream=index','-of','csv=p=0',file], { encoding:'utf8', timeout:12000, windowsHide:true });
    return r.status === 0 && !!String(r.stdout || '').trim();
  } catch (_) { return false; }
}
function sourceFromRequest(req, ownerId) {
  const sourceUpload = req.files && req.files.video && req.files.video[0];
  if (sourceUpload && fs.existsSync(sourceUpload.path)) return { path: sourceUpload.path, uploaded: true };
  const shared = resumableUpload.resolve(ownerId, req.body.sourceRef);
  if (shared) return shared;
  const sourceUrl = String(req.body.sourceUrl || '').trim();
  if (!sourceUrl || !sourceUrl.startsWith('/')) throw new Error('Chưa chọn video nguồn.');
  const resolved = resolvePublicUrlPath(sourceUrl);
  if (!fs.existsSync(resolved)) throw new Error('Video nguồn không còn tồn tại trên server.');
  return { path: resolved, uploaded: false };
}
function cleanup(file) { try { if (file && file.path) fs.unlinkSync(file.path); } catch (_) {} }
function cleanupSource(source) { try { if (source && source.uploaded && source.path) fs.unlinkSync(source.path); } catch (_) {} }
function publicUrl(jobId) { return `/outputs/music_${jobId}/output.mp4`; }
function trimJobs() {
  if (jobs.size <= 250) return;
  const rows = [...jobs.values()].sort((a,b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  for (const row of rows) {
    if (jobs.size <= 200) break;
    if (['done','failed','cancelled'].includes(row.status)) jobs.delete(row.id);
  }
}
function snapshot(job) {
  return { success:true, id:job.id, jobId:job.id, status:job.status, progress:job.progress, outputUrl:job.outputUrl, url:job.outputUrl, name:job.name, duration:job.duration, error:job.error, settings:job.settings, createdAt:job.createdAt, completedAt:job.completedAt || null, queuePosition:mediaQueue.position(job.id), priority:'normal' };
}
function requesterId(req) { return req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.query.userId || req.body?.userId || 'demo_user').trim() : ''); }
function killPid(pid) { try { if (Number(pid) > 0) process.kill(Number(pid), 'SIGTERM'); return true; } catch (_) { return false; } }
function persist(ownerId, jobId, patch) { if (ownerId) mediaJobs.update(jobId, patch); }

async function processMix({ job, ownerId, source, music, output, args, fallbackArgs,billing }) {
  try {
    job.status = 'running';
    job.progress = 2;
    persist(ownerId, job.id, { status:'running', progress:2 });
    let persisted = 2;
    const onProgress = (pct) => {
      job.progress = Math.max(job.progress || 0, Math.min(99, pct));
      if (job.progress >= persisted + 4) {
        persisted = job.progress;
        persist(ownerId, job.id, { status:'running', progress:job.progress });
      }
    };

    let result = await runFfmpeg({ command: FFMPEG, args, duration: job.duration, onProgress, onSpawn(child){ job.pid = child.pid; } });
    job.pid = null;
    if (job.cancelRequested || job.status === 'cancelled') return;
    if (result.code !== 0 || !fs.existsSync(output)) {
      try { if (fs.existsSync(output)) fs.unlinkSync(output); } catch (_) {}
      job.progress = Math.max(job.progress, 8);
      persist(ownerId, job.id, { status:'running', progress:job.progress });
      result = await runFfmpeg({ command: FFMPEG, args: fallbackArgs, duration: job.duration, onProgress, onSpawn(child){ job.pid = child.pid; } });
      job.pid = null;
      if (job.cancelRequested || job.status === 'cancelled') return;
    }
    if (result.code !== 0 || !fs.existsSync(output)) {
      const detail = result.error?.code === 'ENOENT' ? 'Không tìm thấy FFmpeg.' : String(result.stderr || '').slice(-1000);
      throw new Error(`Ghép nhạc thất bại. ${detail || 'Kiểm tra FFmpeg hoặc định dạng file.'}`.trim());
    }

    job.status = 'done';
    job.progress = 100;
    job.outputUrl = publicUrl(job.id);
    job.completedAt = new Date().toISOString();
    persist(ownerId, job.id, { status:'done', progress:100, outputUrl:job.outputUrl, error:null });
  } catch (error) {
    if (job.cancelRequested || job.status === 'cancelled') {
      job.status = 'cancelled';
      job.error = null;
      job.completedAt = job.completedAt || new Date().toISOString();
      persist(ownerId, job.id, { status:'cancelled', error:null, progress:job.progress, cancelledAt:job.completedAt });
    } else {
      job.status = 'failed';
      job.error = error?.message || 'Không ghép được nhạc.';
      if(billing)requestBilling.refund(billing,job.error);
      job.completedAt = new Date().toISOString();
      persist(ownerId, job.id, { status:'failed', error:job.error, progress:job.progress });
    }
  } finally {
    job.pid = null;
    cleanupSource(source);
    cleanup(music);
  }
}

router.post('/mix', upload.fields([{ name:'video', maxCount:1 }, { name:'music', maxCount:1 }]), (req, res) => {
  let source = null,billing=null;
  const ownerId = req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.body.userId || 'demo_user').trim() : '');
  const music = req.files && req.files.music && req.files.music[0];
  try {
    const uploadedVideo = req.files && req.files.video && req.files.video[0];
    if (uploadedVideo && !validateUploadedFile(uploadedVideo, ['video'])) throw new Error('Video nguồn không khớp định dạng thực tế.');
    if (music && !validateUploadedFile(music, ['audio','video'])) throw new Error('File nhạc không khớp định dạng thực tế.');
    source = sourceFromRequest(req, ownerId);
    if (!music || !fs.existsSync(music.path)) throw new Error('Hãy chọn file nhạc hoặc video có âm thanh.');
    if (!hasAudio(music.path)) throw new Error('File đã chọn không có luồng âm thanh để trích.');

    const duration = probeDuration(source.path);
    if (!duration) throw new Error('Không đọc được thời lượng video nguồn.');
    const trackDuration = probeDuration(music.path);
    const trackStart = clamp(req.body.trackStart, 0, Math.max(0, trackDuration - .05), 0);
    const requestedEnd = Number(req.body.trackEnd);
    const trackEnd = Number.isFinite(requestedEnd) && requestedEnd > trackStart ? Math.min(requestedEnd, trackDuration || requestedEnd) : 0;
    const videoStart = clamp(req.body.videoStart, 0, Math.max(0, duration - .05), 0);
    const musicVolume = clamp(req.body.musicVolume, 0, 200, 100) / 100;
    const fadeIn = clamp(req.body.fadeIn, 0, 10, 0);
    const fadeOut = clamp(req.body.fadeOut, 0, 10, 0);
    const mode = ['keep','down','replace'].includes(req.body.originalMode) ? req.body.originalMode : 'down';
    const originalVolume = mode === 'replace' ? 0 : (mode === 'down' ? .25 : 1);
    const delayMs = Math.max(0, Math.round(videoStart * 1000));
    const sourceHasAudio = hasAudio(source.path);

    const jobId = crypto.randomBytes(8).toString('hex');
    const outDir = path.join(OUTPUTS_DIR, `music_${jobId}`);
    fs.mkdirSync(outDir, { recursive: true });
    const output = path.join(outDir, 'output.mp4');
    const settings = { trackStart, trackEnd: trackEnd || null, videoStart, musicVolume: Math.round(musicVolume * 100), originalMode: mode, fadeIn, fadeOut };
    const dedupeKey = fingerprint('music',[source.path,music.path],settings);
    const job = { id:jobId, ownerId, status:'queued', progress:0, outputUrl:null, name:`qtb-music-${jobId}.mp4`, duration, error:null, settings, createdAt:new Date().toISOString(), pid:null, cancelRequested:false };
    jobs.set(jobId, job); trimJobs();
    if (ownerId) mediaJobs.create({ ownerId, sourceId:jobId, kind:'music', title:'Audio Studio · Ghép nhạc', status:'queued', progress:0, settings, priority:'normal' });

    const trim = trackEnd > trackStart ? `:end=${trackEnd.toFixed(3)}` : '';
    const selectedDuration = trackEnd > trackStart ? trackEnd - trackStart : Math.max(0, trackDuration - trackStart);
    const fades = [];
    if (fadeIn > 0) fades.push(`afade=t=in:st=0:d=${Math.min(fadeIn, selectedDuration || fadeIn).toFixed(3)}`);
    if (fadeOut > 0 && selectedDuration > 0) fades.push(`afade=t=out:st=${Math.max(0, selectedDuration - fadeOut).toFixed(3)}:d=${Math.min(fadeOut, selectedDuration).toFixed(3)}`);
    const musicChain = `[1:a]atrim=start=${trackStart.toFixed(3)}${trim},asetpts=PTS-STARTPTS,volume=${musicVolume.toFixed(3)}${fades.length ? ',' + fades.join(',') : ''},adelay=${delayMs}|${delayMs}[music]`;
    const filter = sourceHasAudio && originalVolume > 0
      ? `${musicChain};[0:a]volume=${originalVolume.toFixed(3)}[orig];[orig][music]amix=inputs=2:duration=first:dropout_transition=2,aresample=async=1:first_pts=0[aout]`
      : `${musicChain};[music]apad,atrim=0:${duration.toFixed(3)},aresample=async=1:first_pts=0[aout]`;

    const base = ['-y','-i',source.path,'-i',music.path,'-filter_complex',filter,'-map','0:v:0','-map','[aout]'];
    const args = [...base,'-c:v','copy','-c:a','aac','-b:a','192k','-t',duration.toFixed(3),'-movflags','+faststart','-progress','pipe:1','-nostats',output];
    const fallbackArgs = [...base,'-c:v','libx264','-preset','veryfast','-crf','22','-c:a','aac','-b:a','192k','-t',duration.toFixed(3),'-movflags','+faststart','-progress','pipe:1','-nostats',output];

    const quote=servicePricing.localRenderQuote(duration);billing=requestBilling.reserve(req,{amount:quote.coins,feature:'music_mix',title:'Audio Studio · Ghép nhạc',note:`${quote.minutes} phút xử lý video`,sourceId:`music_${jobId}`});if(!billing.ok)throw Object.assign(Error(billing.error),{status:billing.status});
    job.billing=billing;
    const queued = mediaQueue.enqueue({ id:jobId, ownerId, kind:'music', priority:'normal', dedupeKey, run:() => processMix({ job, ownerId, source, music, output, args, fallbackArgs,billing }), onDedupeComplete:(result)=>{job.status=result.status;job.progress=result.progress||0;job.outputUrl=result.outputUrl||null;job.error=result.error||null;job.completedAt=new Date().toISOString();}, onTimeout:() => { job.cancelRequested=true; job.status='failed'; job.error='Ghép nhạc vượt quá thời gian xử lý cho phép.';if(billing)requestBilling.refund(billing,job.error); if(job.pid) killPid(job.pid); persist(ownerId,job.id,{status:'failed',error:job.error,progress:job.progress}); } });
    if (!queued.ok) {
      if(billing)requestBilling.refund(billing,queued.error);
      jobs.delete(jobId); cleanupSource(source); cleanup(music);
      if (ownerId) mediaJobs.update(jobId,{status:'failed',error:queued.error,progress:0});
      return res.status(503).json({success:false,error:queued.error});
    }
    if(queued.deduped||queued.cached){if(billing)requestBilling.refund(billing,'Đã có kết quả xử lý dùng lại.');cleanupSource(source);cleanup(music);}
    res.status(202).json({ success:true, jobId, status:queued.cached?'done':'queued', queuePosition:queued.position, pollUrl:`/api/music/jobs/${jobId}`, duration, settings,coinCost:queued.deduped||queued.cached?0:billing?.coins||0,newBalance:billing?.newBalance,deduped:!!queued.deduped, cacheHit:!!queued.cached, duplicateOf:queued.duplicateOf||null });
  } catch (error) {
    if(billing)requestBilling.refund(billing,error.message);
    cleanupSource(source);
    cleanup(music);
    res.status(error.status||400).json({ success:false, error:error?.message || 'Không ghép được nhạc.' });
  }
});


router.post('/jobs/:jobId/cancel', (req, res) => {
  const key = String(req.params.jobId || '').trim();
  const userId = requesterId(req);
  if (!userId) return res.status(401).json({ success:false, error:'Bạn cần đăng nhập.' });
  const local = jobs.get(key);
  const saved = mediaJobs.getForOwner(key, userId);
  if (local && local.ownerId && String(local.ownerId) !== String(userId)) return res.status(403).json({ success:false, error:'Không có quyền hủy tác vụ này.' });
  if (!local && (!saved || saved.kind !== 'music')) return res.status(404).json({ success:false, error:'Không tìm thấy tác vụ ghép nhạc.' });
  const current = local || saved;
  if (['done','failed','cancelled'].includes(current.status)) return res.json({ success:true, job:snapshot(local || current) });
  if(local&&local.status==='queued'&&local.billing)requestBilling.refund(local.billing,'Đã hủy trước khi bắt đầu xử lý.');
  if (local) {
    local.cancelRequested = true;
    local.status = 'cancelled';
    local.completedAt = new Date().toISOString();
    if (local.pid) killPid(local.pid);
  }
  const updated = mediaJobs.update(key, { status:'cancelled', error:null, cancelledAt:new Date().toISOString() });
  res.json({ success:true, job:local ? snapshot(local) : updated });
});

router.get('/jobs/:jobId', (req, res) => {
  const key = String(req.params.jobId || '').trim();
  const local = jobs.get(key);
  if (local) { const uid=requesterId(req); if(local.ownerId&&String(local.ownerId)!==String(uid)) return res.status(403).json({success:false,error:'Không có quyền xem tác vụ này.'}); return res.json(snapshot(local)); }
  const ownerId = req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.query.userId || 'demo_user') : '');
  const saved = ownerId ? mediaJobs.getForOwner(key, ownerId) : null;
  if (!saved || saved.kind !== 'music') return res.status(404).json({ success:false, error:'Không tìm thấy tác vụ ghép nhạc.' });
  res.json({ success:true, jobId:saved.id, ...saved, url:saved.outputUrl || null, name:`qtb-music-${saved.sourceId || saved.id}.mp4` });
});

module.exports = router;
