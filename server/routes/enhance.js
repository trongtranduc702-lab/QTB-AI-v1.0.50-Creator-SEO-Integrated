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
const uploadDir = path.join(DATA_ROOT, 'enhance-uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  dest: uploadDir,
  limits: { fileSize: Math.max(100, Number(process.env.MAX_ENHANCE_UPLOAD_MB || 2048)) * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const type = String(file.mimetype || '').toLowerCase();
    if (type.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(file.originalname || '')) return cb(null, true);
    cb(new Error('Chỉ hỗ trợ file video.'));
  }
});
function clamp(value, min, max, fallback) { const n = Number(value); return Math.min(max, Math.max(min, Number.isFinite(n) ? n : fallback)); }
function cleanupSource(source) { try { if (source && source.uploaded && source.path) fs.unlinkSync(source.path); } catch (_) {} }
function sourceFromRequest(req, ownerId) {
  if (req.file && fs.existsSync(req.file.path)) return { path:req.file.path, uploaded:true };
  const shared = resumableUpload.resolve(ownerId, req.body.sourceRef);
  if (shared) return shared;
  const sourceUrl = String(req.body.sourceUrl || '').trim();
  if (!sourceUrl || !sourceUrl.startsWith('/')) throw new Error('Chưa chọn video nguồn.');
  const resolved = resolvePublicUrlPath(sourceUrl);
  if (!fs.existsSync(resolved)) throw new Error('Video nguồn không còn tồn tại trên server.');
  return { path:resolved, uploaded:false };
}
function probe(file) {
  try {
    const r = spawnSync(FFPROBE, ['-v','error','-select_streams','v:0','-show_entries','stream=width,height:format=duration','-of','json',file], { encoding:'utf8', timeout:15000, windowsHide:true });
    const data = JSON.parse(r.stdout || '{}'); const stream = (data.streams || [])[0] || {};
    return { width:Number(stream.width)||0, height:Number(stream.height)||0, duration:Number(data.format?.duration)||0 };
  } catch (_) { return { width:0, height:0, duration:0 }; }
}
function even(n) { return Math.max(2, Math.round(n / 2) * 2); }
function targetSize(info, resolution) {
  if (!['1080p','2k'].includes(resolution)) return null;
  const landscape = info.width >= info.height;
  const box = resolution === '2k' ? (landscape ? [2560,1440] : [1440,2560]) : (landscape ? [1920,1080] : [1080,1920]);
  if (!info.width || !info.height || info.width >= box[0] || info.height >= box[1]) return null;
  const ratio = Math.min(box[0] / info.width, box[1] / info.height);
  return [even(info.width * ratio), even(info.height * ratio)];
}
function publicUrl(jobId) { return `/outputs/enhance_${jobId}/output.mp4`; }
function trimJobs() {
  if (jobs.size <= 250) return;
  const rows = [...jobs.values()].sort((a,b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  for (const row of rows) {
    if (jobs.size <= 200) break;
    if (['done','failed','cancelled'].includes(row.status)) jobs.delete(row.id);
  }
}
function snapshot(job) {
  return { success:true, id:job.id, jobId:job.id, status:job.status, progress:job.progress, outputUrl:job.outputUrl, url:job.outputUrl, name:job.name, duration:job.duration, source:job.source, output:job.output, settings:job.settings, error:job.error, createdAt:job.createdAt, completedAt:job.completedAt || null, queuePosition:mediaQueue.position(job.id), priority:'normal' };
}
function requesterId(req) { return req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.query.userId || req.body?.userId || 'demo_user').trim() : ''); }
function killPid(pid) { try { if (Number(pid) > 0) process.kill(Number(pid), 'SIGTERM'); return true; } catch (_) { return false; } }
function persist(ownerId, jobId, patch) { if (ownerId) mediaJobs.update(jobId, patch); }

async function processEnhance({ job, ownerId, source, outputPath, args,billing }) {
  try {
    job.status = 'running';
    job.progress = 2;
    persist(ownerId, job.id, { status:'running', progress:2 });
    let persisted = 2;
    const result = await runFfmpeg({
      command: FFMPEG,
      args,
      duration: job.duration,
      onSpawn(child) { job.pid = child.pid; },
      onProgress(pct) {
        job.progress = Math.max(job.progress || 0, Math.min(99, pct));
        if (job.progress >= persisted + 4) {
          persisted = job.progress;
          persist(ownerId, job.id, { status:'running', progress:job.progress });
        }
      }
    });
    job.pid = null;
    if (job.cancelRequested || job.status === 'cancelled') return;
    if (result.code !== 0 || !fs.existsSync(outputPath)) {
      const detail = result.error?.code === 'ENOENT' ? 'Không tìm thấy FFmpeg.' : String(result.stderr || '').slice(-1000);
      throw new Error(`Tăng nét thất bại. ${detail || 'Hãy thử mức nhẹ hơn.'}`.trim());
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
      job.error = error?.message || 'Không tăng nét được video.';
      if(billing)requestBilling.refund(billing,job.error);
      job.completedAt = new Date().toISOString();
      persist(ownerId, job.id, { status:'failed', error:job.error, progress:job.progress });
    }
  } finally {
    job.pid = null;
    cleanupSource(source);
  }
}

router.post('/sharpen', upload.single('video'), (req, res) => {
  let source = null,billing=null;
  const ownerId = req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.body.userId || 'demo_user').trim() : '');
  try {
    if (req.file && !validateUploadedFile(req.file, ['video'])) throw new Error('Video tải lên không khớp định dạng thực tế.');
    source = sourceFromRequest(req, ownerId);
    const info = probe(source.path);
    if (!info.duration) throw new Error('Không đọc được video nguồn.');
    const strength = clamp(req.body.strength,0,100,55), denoise = clamp(req.body.denoise,0,100,20);
    const resolution = ['original','1080p','2k'].includes(req.body.resolution) ? req.body.resolution : 'original';
    const size = targetSize(info,resolution);
    const amount = (0.25 + strength / 100 * 1.15).toFixed(3);
    const chromaAmount = Math.max(0,Number(amount)*0.15).toFixed(3);
    const spatial=(0.5+denoise/100*2.5).toFixed(2), temporal=(0.5+denoise/100*3.5).toFixed(2);
    const filters=[];
    if(size) filters.push(`scale=${size[0]}:${size[1]}:flags=lanczos`);
    if(denoise>0) filters.push(`hqdn3d=${spatial}:${spatial}:${temporal}:${temporal}`);
    filters.push(`unsharp=5:5:${amount}:3:3:${chromaAmount}`,'eq=contrast=1.025:saturation=1.035','format=yuv420p');

    const jobId=crypto.randomBytes(8).toString('hex');
    const outDir=path.join(OUTPUTS_DIR,`enhance_${jobId}`);
    fs.mkdirSync(outDir,{recursive:true});
    const outputPath=path.join(outDir,'output.mp4');
    const settings={strength,denoise,resolution};
    const dedupeKey=fingerprint('enhance',[source.path],settings);
    const outputMeta=size?{width:size[0],height:size[1]}:{width:info.width,height:info.height};
    const job={id:jobId,ownerId,status:'queued',progress:0,outputUrl:null,name:`qtb-sharp-${jobId}.mp4`,duration:info.duration,source:{width:info.width,height:info.height},output:outputMeta,settings,error:null,createdAt:new Date().toISOString(),pid:null,cancelRequested:false};
    jobs.set(jobId,job);trimJobs();
    if(ownerId)mediaJobs.create({ownerId,sourceId:jobId,kind:'enhance',title:'Nâng chất lượng · Tăng nét',status:'queued',progress:0,settings,priority:'normal'});

    const args=['-y','-i',source.path,'-vf',filters.join(','),'-map','0:v:0','-map','0:a?','-c:v','libx264','-preset','veryfast','-crf',strength>=75?'18':'20','-c:a','aac','-b:a','192k','-movflags','+faststart','-progress','pipe:1','-nostats',outputPath];
    const quote=servicePricing.localRenderQuote(info.duration);billing=requestBilling.reserve(req,{amount:quote.coins,feature:'video_enhance',title:'Nâng chất lượng · Tăng nét',note:`${quote.minutes} phút xử lý video`,sourceId:`enhance_${jobId}`});if(!billing.ok)throw Object.assign(Error(billing.error),{status:billing.status});job.billing=billing;
    const queued=mediaQueue.enqueue({id:jobId,ownerId,kind:'enhance',priority:'normal',dedupeKey,run:()=>processEnhance({job,ownerId,source,outputPath,args,billing}),onDedupeComplete:(result)=>{job.status=result.status;job.progress=result.progress||0;job.outputUrl=result.outputUrl||null;job.error=result.error||null;job.completedAt=new Date().toISOString();},onTimeout:()=>{job.cancelRequested=true;job.status='failed';job.error='Tăng nét vượt quá thời gian xử lý cho phép.';if(billing)requestBilling.refund(billing,job.error);if(job.pid)killPid(job.pid);persist(ownerId,job.id,{status:'failed',error:job.error,progress:job.progress});}});
    if(!queued.ok){if(billing)requestBilling.refund(billing,queued.error);jobs.delete(jobId);cleanupSource(source);if(ownerId)mediaJobs.update(jobId,{status:'failed',error:queued.error,progress:0});return res.status(503).json({success:false,error:queued.error});}
    if(queued.deduped||queued.cached){if(billing)requestBilling.refund(billing,'Đã có kết quả xử lý dùng lại.');cleanupSource(source);}
    res.status(202).json({success:true,jobId,status:queued.cached?'done':'queued',queuePosition:queued.position,pollUrl:`/api/enhance/jobs/${jobId}`,duration:info.duration,source:job.source,output:outputMeta,settings,coinCost:queued.deduped||queued.cached?0:billing?.coins||0,newBalance:billing?.newBalance,deduped:!!queued.deduped,cacheHit:!!queued.cached,duplicateOf:queued.duplicateOf||null});
  } catch(error) {
    if(billing)requestBilling.refund(billing,error.message);
    cleanupSource(source);
    res.status(error.status||400).json({success:false,error:error?.message||'Không tăng nét được video.'});
  }
});


router.post('/jobs/:jobId/cancel',(req,res)=>{
  const key=String(req.params.jobId||'').trim();
  const userId=requesterId(req);
  if(!userId)return res.status(401).json({success:false,error:'Bạn cần đăng nhập.'});
  const local=jobs.get(key),saved=mediaJobs.getForOwner(key,userId);
  if(local&&local.ownerId&&String(local.ownerId)!==String(userId))return res.status(403).json({success:false,error:'Không có quyền hủy tác vụ này.'});
  if(!local&&(!saved||saved.kind!=='enhance'))return res.status(404).json({success:false,error:'Không tìm thấy tác vụ tăng nét.'});
  const current=local||saved;
  if(['done','failed','cancelled'].includes(current.status))return res.json({success:true,job:local?snapshot(local):current});
  if(local&&local.status==='queued'&&local.billing)requestBilling.refund(local.billing,'Đã hủy trước khi bắt đầu xử lý.');
  mediaQueue.cancelQueued(key);
  if(local){local.cancelRequested=true;local.status='cancelled';local.completedAt=new Date().toISOString();if(local.pid)killPid(local.pid);}
  const updated=mediaJobs.update(key,{status:'cancelled',error:null,cancelledAt:new Date().toISOString()});
  res.json({success:true,job:local?snapshot(local):updated});
});

router.get('/jobs/:jobId',(req,res)=>{
  const key=String(req.params.jobId||'').trim();
  const local=jobs.get(key);
  if(local){const uid=requesterId(req);if(local.ownerId&&String(local.ownerId)!==String(uid))return res.status(403).json({success:false,error:'Không có quyền xem tác vụ này.'});return res.json(snapshot(local));}
  const ownerId=req.user?.userId||(process.env.NODE_ENV!=='production'?String(req.query.userId||'demo_user'):'');
  const saved=ownerId?mediaJobs.getForOwner(key,ownerId):null;
  if(!saved||saved.kind!=='enhance')return res.status(404).json({success:false,error:'Không tìm thấy tác vụ tăng nét.'});
  res.json({success:true,jobId:saved.id,...saved,url:saved.outputUrl||null,name:`qtb-sharp-${saved.sourceId||saved.id}.mp4`});
});

module.exports = router;
