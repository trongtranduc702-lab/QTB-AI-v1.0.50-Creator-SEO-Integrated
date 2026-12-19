const sceneQuality = require('../../public/js/qtb-scene-quality');
const creatorCheck = require('../../public/js/qtb-creator-preflight');
const subtitleCues = require('../../public/js/qtb-subtitle-cues');
const creatorRemote=require('../services/creator-remote');
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { spawnSync, spawn } = require('child_process');
const dns = require('dns').promises;
const os = require('os');
const { DATA_ROOT, OUTPUTS_DIR } = require('../storage');
const openai = require('../services/openai-core');
const { contractsVersion, getTemplateContract, normalizeTemplateData } = require('../services/template-contracts');
const outputDirector = require('../services/output-director');
const renderProfile = require('../services/creator-render-profile');
const sourceFraming = require('../services/source-framing');
const sceneDirector = require('../services/scene-director');
const creatorCopilot = require('../services/creator-copilot');
const creatorAiToolsV1000 = require('../services/creator-ai-tools-v1000');
const creatorAssets = require('../services/creator-assets');
const ttsService = require('../services/tts');
const objectStorage = require('../services/object-storage');
const creatorV500 = require('../services/creator-v500');
const creatorQuality = require('../services/creator-quality-gate');
const outputQualityTuner = require('../services/output-quality-tuner');
const workspacePlatform = require('../services/workspace-platform');
const { readDB: readMainDB, writeDB: writeMainDB, getUser } = require('../data/db');
const creatorCoinLedger=require('../services/coin-ledger');
const creatorCoinSpending=require('../services/coin-spend-control');
const requestBilling=require('../services/request-billing');
const creatorAiLimiter=require('../services/security').createRateLimiter({windowMs:60000,max:8});
const { hasValidSignature } = require('../services/upload-security');
const resumableUpload = require('../services/resumable-upload');
const projectMedia = require('../services/creator-project-media').getStore();

const router = express.Router();
const referenceAnalysis = require('../services/reference-analysis');
const referenceService = referenceAnalysis.getService();
const threadsService = require('../services/threads-projects').getService();
threadsService.setShouldWait(() => creatorActiveWorkerCount() > 0 || referenceAnalysis.isRunning() || require('../services/media-task-queue').summary().active > 0);
threadsService.setOnIdle(() => pumpCreatorRenderQueue());
router.use(require('./reference-analysis').createRouter(referenceService));
router.use(require('./reference-ai').createRouter());
referenceService.setOnIdle(() => pumpCreatorRenderQueue());
referenceService.setShouldWait(() => creatorActiveWorkerCount() > 0 || require('../services/threads-projects').isRunning() || require('../services/media-task-queue').summary().active > 0);
const FFMPEG = String(process.env.FFMPEG_PATH || 'ffmpeg').trim();
const UPLOAD_DIR = path.join(DATA_ROOT, 'video60-uploads');
const TEMPLATE_ENGINE_DIR = path.resolve(__dirname, '..', '..', 'template-engine');
const TEMPLATE_RENDER_SCRIPT = path.join(TEMPLATE_ENGINE_DIR, 'scripts', 'render-video60-template.mjs');
const TEMPLATE_PUBLIC_DIR = path.join(TEMPLATE_ENGINE_DIR, 'public', 'video60-jobs');
const SCENE_CACHE_DIR = path.join(DATA_ROOT, 'video60-scene-cache');
const TEMPLATE_CATALOG_PATH = path.resolve(__dirname, '..', '..', 'public', 'videos', 'tramai-templates', 'catalog.json');
const TEMPLATE_LOCKS_PATH = path.join(TEMPLATE_ENGINE_DIR, 'src', 'templates', 'template-locks.json');
const TEMPLATE_IDS = new Set((() => {
  try {
    const catalog = JSON.parse(fs.readFileSync(TEMPLATE_CATALOG_PATH, 'utf8'));
    return Array.isArray(catalog) ? catalog.map(item => String(item?.id || '')).filter(Boolean) : [];
  } catch (_) { return []; }
})());
const TEMPLATE_LOCKS = (() => {
  try { return JSON.parse(fs.readFileSync(TEMPLATE_LOCKS_PATH, 'utf8')); }
  catch (_) { return {defaults:{creative:{},news:{}},templates:{}}; }
})();
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(OUTPUTS_DIR, { recursive: true });
fs.mkdirSync(TEMPLATE_PUBLIC_DIR, { recursive: true });
fs.mkdirSync(SCENE_CACHE_DIR, { recursive: true });

const MAX_MB = Math.max(100, Number(process.env.MAX_VIDEO60_UPLOAD_MB || process.env.MAX_UPLOAD_FILE_MB || 2048));
const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 24 },
  fileFilter(req, file, cb) {
    const type = String(file.mimetype || '').toLowerCase();
    const name = String(file.originalname || '');
    if (type.startsWith('video/') || type.startsWith('image/') || /\.(mp4|mov|mkv|webm|avi|m4v|jpg|jpeg|png|webp)$/i.test(name)) return cb(null, true);
    cb(new Error('Video 60s chỉ nhận video hoặc ảnh.'));
  }
});

function id() { return crypto.randomBytes(10).toString('hex'); }
function safeId(v) { return /^[a-f0-9]{20}$/i.test(String(v || '')) ? String(v) : ''; }
function renderUserId(req) { return req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.query?.userId || req.body?.userId || 'demo_user').trim() : ''); }
function canAccessRender(req, status) { const uid=renderUserId(req); if (!uid) return false; if (!status?.ownerId) return process.env.NODE_ENV !== 'production'; return String(status.ownerId)===String(uid); }
function extFrom(file) {
  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  if (/^\.(mp4|mov|mkv|webm|avi|m4v|jpg|jpeg|png|webp)$/.test(ext)) return ext;
  if (String(file.mimetype || '').startsWith('image/')) return '.jpg';
  return '.mp4';
}
function persistUpload(file, ownerId) {
  const mediaId = id();
  const target = path.join(UPLOAD_DIR, mediaId + extFrom(file));
  fs.renameSync(file.path, target);
  const meta = {ownerId:String(ownerId||''), id: mediaId, path: target, originalName: file.originalname, mime: file.mimetype, createdAt: Date.now() };
  fs.writeFileSync(path.join(UPLOAD_DIR, mediaId + '.json'), JSON.stringify(meta), 'utf8');
  return meta;
}
function stagedFileFromShared(shared) {
  if (!shared?.path || !fs.existsSync(shared.path)) return null;
  const originalName = String(shared.meta?.name || path.basename(shared.path) || 'source.mp4');
  const ext = path.extname(originalName).toLowerCase() || path.extname(shared.path).toLowerCase() || '.mp4';
  const stagedPath = path.join(UPLOAD_DIR, `shared-stage-${id()}${ext}`);
  try { fs.linkSync(shared.path, stagedPath); }
  catch (_) { fs.copyFileSync(shared.path, stagedPath); }
  return { path:stagedPath, originalname:originalName, mimetype:String(shared.meta?.mime || 'video/mp4'), size:Number(shared.meta?.size || fs.statSync(stagedPath).size), fromShared:true, sourceRef:shared.ref };
}
function readUpload(mediaId) {
  const sid = safeId(mediaId);
  if (!sid) return null;
  const metaPath = path.join(UPLOAD_DIR, sid + '.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (!meta.path || !fs.existsSync(meta.path)) return null;
    return meta;
  } catch (_) { return null; }
}
function cleanupTmp(files) {
  for (const f of files || []) { try { if (f?.path && fs.existsSync(f.path)) fs.unlinkSync(f.path); } catch (_) {} }
}
function stageTrimmedVideo(inputPath, start, end) {
  const target = path.join(UPLOAD_DIR, `trim-${id()}.mp4`);
  const duration = Math.max(0.8, end - start);
  const result = spawnSync(FFMPEG, [
    '-y', '-ss', start.toFixed(3), '-i', inputPath, '-t', duration.toFixed(3),
    '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', target
  ], { windowsHide:true, encoding:'utf8', timeout:Math.max(180000, Math.ceil(duration * 15000)) });
  if (result.status !== 0 || !fs.existsSync(target)) {
    try { fs.rmSync(target, { force:true }); } catch (_) {}
    throw new Error('Không thể cắt đoạn video đã chọn. Hãy thử lại với khoảng thời gian ngắn hơn.');
  }
  return target;
}
function isVideoFile(file) {
  if (!file) return false;
  return hasValidSignature(file, ['video']);
}
function isImageFile(file) {
  if (!file) return false;
  return hasValidSignature(file, ['image']);
}
function hasAudioTrack(filePath) {
  const probe = spawnSync(String(process.env.FFPROBE_PATH || 'ffprobe'), ['-v','error','-select_streams','a:0','-show_entries','stream=index','-of','csv=p=0',filePath], {windowsHide:true,encoding:'utf8',timeout:10000});
  return probe.status === 0 && Boolean(String(probe.stdout || '').trim());
}
function removePersisted(meta) {
  if (!meta) return;
  try { if (meta.path && fs.existsSync(meta.path)) fs.unlinkSync(meta.path); } catch (_) {}
  try { const mp = path.join(UPLOAD_DIR, meta.id + '.json'); if (fs.existsSync(mp)) fs.unlinkSync(mp); } catch (_) {}
}
function parseJson(value, fallback) { try { return JSON.parse(String(value || '')); } catch (_) { return fallback; } }
function templateIdFrom(value) {
  const templateId = String(value || '').trim();
  if (!templateId) return '';
  if (!TEMPLATE_IDS.has(templateId)) throw new Error('Mẫu này chỉ là video tham khảo hoặc chưa có mã dựng. Hãy chọn mẫu có nhãn TẠO ĐƯỢC.');
  return templateId;
}
function bools(value) {
  const raw = parseJson(value, {});
  const keys = ['cuts','captions','zoom','broll','transitions','color','music','hook','cta'];
  return Object.fromEntries(keys.map(k => [k, raw[k] !== false]));
}
function clamp(n, min, max, fallback) { n = Number(n); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; }

function templateLockFor(templateId) {
  const category = String(templateId || '').startsWith('news/') ? 'news' : 'creative';
  const base = TEMPLATE_LOCKS.defaults?.[category] || {};
  const override = TEMPLATE_LOCKS.templates?.[templateId] || {};
  const mergeRole = key => ({...(base[key] || {}), ...(override[key] || {})});
  return {
    ...base,
    ...override,
    headlineMax: mergeRole('headlineMax'),
    bodyMax: mergeRole('bodyMax'),
    minSceneSeconds: mergeRole('minSceneSeconds'),
    cameraByRole: mergeRole('cameraByRole'),
    transitionByRole: mergeRole('transitionByRole'),
    roleVariants: mergeRole('roleVariants'),
    allowedCameraMoves: override.allowedCameraMoves || base.allowedCameraMoves || ['static'],
    allowedTransitions: override.allowedTransitions || base.allowedTransitions || ['cut','fade'],
  };
}
function limitTemplateText(value, maxChars) {
  const clean = String(value || '').replace(/\s+/g, ' ').trim();
  const max = Math.max(0, Number(maxChars) || 0);
  if (!max) return '';
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, Math.max(1, max - 1));
  const boundary = cut.lastIndexOf(' ');
  return `${cut.slice(0, boundary > max * 0.58 ? boundary : cut.length).trimEnd()}…`;
}

const CAMERA_MOVES = new Set(['static','push_in','pull_out','pan_left','pan_right','tilt_up','tilt_down','tracking','parallax','handheld','whip_left','whip_right','crash_zoom']);
const MOTION_MODES = new Set(['clean','dynamic','cinematic','viral']);
const SCENE_TRANSITIONS = new Set(['cut','fade','slide_left','slide_right','zoom','whip']);
function fallbackCamera(effect) {
  return ({zoom_in:'push_in', zoom_out:'pull_out', punch:'crash_zoom', pan:'pan_right'})[String(effect || '')] || 'static';
}
function fallbackEffect(cameraMove) {
  if (cameraMove === 'push_in') return 'zoom_in';
  if (cameraMove === 'pull_out') return 'zoom_out';
  if (cameraMove === 'crash_zoom') return 'punch';
  if (/^(pan_|tilt_|tracking|parallax)/.test(String(cameraMove || ''))) return 'pan';
  return 'none';
}

function buildMediaPreviews(files, workDir, max = 12) {
  fs.mkdirSync(workDir, { recursive: true });
  const out = [];
  for (let i = 0; i < Math.min(max, (files || []).length); i += 1) {
    const file = files[i];
    try {
      let previewPath = '';
      if (String(file.mimetype || '').startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(String(file.originalname || ''))) {
        previewPath = path.join(workDir, `media-${String(i + 1).padStart(2, '0')}.jpg`);
        const r = spawnSync(FFMPEG, ['-y', '-i', file.path, '-frames:v', '1', '-vf', "scale='min(512,iw)':-2", '-q:v', '5', previewPath], { windowsHide:true, encoding:'utf8', timeout:30000 });
        if (r.status !== 0 || !fs.existsSync(previewPath)) previewPath = '';
      } else if (isVideoFile(file)) {
        const frames = openai.extractFrames(file.path, path.join(workDir, `video-${i}`), { count:1, width:512 });
        previewPath = frames[0]?.path || '';
      }
      if (previewPath && fs.existsSync(previewPath)) out.push({ index:i, name:file.originalname, dataUrl:openai.imagePathToDataUrl(previewPath) });
    } catch (_) { /* media lỗi preview thì bỏ qua, vẫn có thể render nếu ffmpeg đọc được */ }
  }
  return out;
}

const STYLE_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    name: { type: 'string' },
    summary: { type: 'string' },
    pace: { type: 'string', enum: ['slow','medium','fast','very_fast'] },
    hookSeconds: { type: 'number' },
    averageCutSeconds: { type: 'number' },
    captionStyle: { type: 'string' },
    captionPosition: { type: 'string', enum: ['top','center','bottom'] },
    keywordHighlight: { type: 'boolean' },
    zoomStyle: { type: 'string' },
    zoomFrequencyPerMinute: { type: 'number' },
    brollFrequencyPerMinute: { type: 'number' },
    transitionStyle: { type: 'string' },
    colorStyle: { type: 'string' },
    musicStyle: { type: 'string' },
    ctaStyle: { type: 'string' },
    notes: { type: 'array', items: { type: 'string' } }
  },
  required: ['name','summary','pace','hookSeconds','averageCutSeconds','captionStyle','captionPosition','keywordHighlight','zoomStyle','zoomFrequencyPerMinute','brollFrequencyPerMinute','transitionStyle','colorStyle','musicStyle','ctaStyle','notes']
};

const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    title: { type: 'string' },
    hook: { type: 'string' },
    totalSeconds: { type: 'number' },
    summary: { type: 'string' },
    scenes: {
      type: 'array', minItems: 1, maxItems: 18,
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          start: { type: 'number' }, end: { type: 'number' },
          caption: { type: 'string' }, reason: { type: 'string' },
          effect: { type: 'string', enum: ['none','zoom_in','zoom_out','punch','pan'] },
          sceneRole: { type: 'string', enum: ['hook','body','ending'] },
          cameraMove: { type: 'string', enum: ['static','push_in','pull_out','pan_left','pan_right','tilt_up','tilt_down','tracking','parallax','handheld','whip_left','whip_right','crash_zoom'] },
          cameraIntensity: { type: 'number' },
          anchorX: { type: 'number' }, anchorY: { type: 'number' },
          motionMode: { type: 'string', enum: ['clean','dynamic','cinematic','viral'] },
          transition: { type: 'string', enum: ['cut','fade','slide_left','slide_right','zoom','whip'] },
          useMedia: { type: 'boolean' }, assetIndex: { type: 'integer' }
        },
        required: ['start','end','caption','reason','effect','sceneRole','cameraMove','cameraIntensity','anchorX','anchorY','motionMode','transition','useMedia','assetIndex']
      }
    }
  },
  required: ['title','hook','totalSeconds','summary','scenes']
};

function framePrompt(frames) {
  return frames.map((f, i) => `Frame ${i + 1}: ${f.time.toFixed(1)}s`).join(', ');
}


// ---- AI Scene Director v4.10 -------------------------------------------------

router.get('/creator-tools/status', (req,res) => {
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,...creatorAiToolsV1000.status()});
});

function creatorAiQuoteResponse(req,res,quote){
  if(process.env.NODE_ENV==='production'&&!workspacePlatform.currentUserId(req))return res.status(401).json({success:false,error:'Đăng nhập để dùng AI Creator.'});
  const uid=req.user?.userId||workspacePlatform.currentUserId(req);
  const coins=uid?Number(quote.coins)||0:0;
  if(uid&&coins){const db=readMainDB(),user=getUser(db,uid,req.user);if(!user)return res.status(401).json({success:false,error:'Tài khoản không hợp lệ.'});if(user.balance<coins)return res.status(402).json({success:false,error:'Không đủ Coin cho mức tối đa của lượt AI này.'});const budget=creatorCoinSpending.canCharge(db,uid,coins);if(!budget.ok)return res.status(429).json({success:false,error:budget.error});}
  return res.json({success:true,provider:quote.provider,model:quote.model||null,estimatedCoins:coins,maxCoins:coins});
}
function chargeCreatorAi(req,quote,usage,sourcePrefix,title){
  const uid=req.user?.userId||workspacePlatform.currentUserId(req);const coins=uid?Math.max(0,Number(usage?.coins)||Number(quote.coins)||0):0;
  if(!uid||!coins)return {coins:0};
  const db=readMainDB();const result=creatorCoinLedger.chargeCoin(db,{userId:uid,amount:coins,feature:'creator_ai',type:'charge',sourceId:sourcePrefix+'_'+crypto.randomBytes(12).toString('hex'),title,note:`${usage?.provider||quote.provider}${usage?.model||quote.model?' · '+(usage?.model||quote.model):''}`});
  if(!result.ok)throw Object.assign(new Error(result.error||'Không thể trừ Coin AI.'),{status:402});
  if(!Array.isArray(db.usage))db.usage=[];db.usage.push({id:sourcePrefix+'_'+crypto.randomBytes(12).toString('hex'),type:'creator_ai',userId:uid,provider:usage?.provider||quote.provider,model:usage?.model||quote.model||'',apiCostUsdEstimate:usage?.providerUsd||0,coinCost:coins,status:'done',createdAt:new Date().toISOString()});writeMainDB(db);
  return {coins,newBalance:result.newBalance};
}
function reserveCreatorService(req,amount,title,note,feature='creator_ai'){const bill=requestBilling.reserve(req,{amount,feature,title,note});if(!bill.ok)throw Object.assign(new Error(bill.error),{status:bill.status});return bill}
function actualOpenAiCoins(result,fallback){const usage=result?.raw?.usage;if(!usage)return fallback;return require('../services/service-pricing').openAiTextUsageQuote({model:result.raw.model||process.env.OPENAI_TEXT_MODEL||'gpt-6.2-sol',usage}).coins}

router.post('/creator-tools/quote',creatorAiLimiter,(req,res)=>{try{creatorAiQuoteResponse(req,res,creatorAiToolsV1000.quote(req.body?.tool,{text:req.body?.text,context:req.body?.context||{}}))}catch(e){res.status(e.status||400).json({success:false,error:e.message})}});
router.post('/creator-tools/run', creatorAiLimiter,async (req,res) => {
  try {
    const tool=String(req.body?.tool||'').trim();
    const quote=creatorAiToolsV1000.quote(tool,{text:req.body?.text,context:req.body?.context||{}});
    if(Number(req.body?.acceptedCoins)!==(req.user?.userId||workspacePlatform.currentUserId(req)?Number(quote.coins)||0:0))return res.status(409).json({success:false,error:'Chi phí AI đã thay đổi. Lấy báo giá lại trước khi tiếp tục.'});
    if(process.env.NODE_ENV==='production'&&!workspacePlatform.currentUserId(req))return res.status(401).json({success:false,error:'Đăng nhập để dùng AI Creator.'});
    const uid=req.user?.userId||workspacePlatform.currentUserId(req);
    if(uid&&quote.coins){const db=readMainDB(),user=getUser(db,uid,req.user);if(!user||user.balance<quote.coins)return res.status(402).json({success:false,error:'Không đủ Coin cho lượt AI này.'});const budget=creatorCoinSpending.canCharge(db,uid,quote.coins);if(!budget.ok)return res.status(429).json({success:false,error:budget.error});}
    const out=await creatorAiToolsV1000.run(tool,{text:req.body?.text,context:req.body?.context||{}});
    const billed=chargeCreatorAi(req,quote,out.usage,'creator_tool','Creator AI · '+(out.label||tool));
    return res.json({success:true,...out,coinCost:billed.coins,...(billed.newBalance===undefined?{}:{newBalance:billed.newBalance})});
  } catch (e) {
    return res.status(Number(e.status)||400).json({success:false,error:e.message||'Creator AI Tool không xử lý được yêu cầu.'});
  }
});

router.get('/creator-copilot/status', (req,res) => {
  res.json({success:true,version:'6.30',openaiReady:openai.isConfigured(),mode:openai.isConfigured()?'openai':'local-fallback',actions:[...creatorCopilot.ACTION_TYPES]});
});

router.post('/creator-copilot/quote',creatorAiLimiter,(req,res)=>{try{creatorAiQuoteResponse(req,res,creatorCopilot.quote(req.body?.command,req.body?.context||{}))}catch(e){res.status(e.status||400).json({success:false,error:e.message})}});
router.post('/creator-copilot/plan', creatorAiLimiter,async (req,res) => {
  try {
    const command=String(req.body?.command||'').trim();
    if(command.length<2 || command.length>1200) return res.status(400).json({success:false,error:'Yêu cầu Copilot phải dài 2–1200 ký tự.'});
    const quote=creatorCopilot.quote(command,req.body?.context||{});
    if(Number(req.body?.acceptedCoins)!==(req.user?.userId||workspacePlatform.currentUserId(req)?Number(quote.coins)||0:0))return res.status(409).json({success:false,error:'Chi phí Copilot đã thay đổi. Lấy báo giá lại trước khi tiếp tục.'});
    if(process.env.NODE_ENV==='production'&&!workspacePlatform.currentUserId(req))return res.status(401).json({success:false,error:'Đăng nhập để dùng Creator Copilot.'});
    const uid=req.user?.userId||workspacePlatform.currentUserId(req);
    if(uid&&quote.coins){const db=readMainDB(),user=getUser(db,uid,req.user);if(!user||user.balance<quote.coins)return res.status(402).json({success:false,error:'Không đủ Coin cho lượt Copilot này.'});const budget=creatorCoinSpending.canCharge(db,uid,quote.coins);if(!budget.ok)return res.status(429).json({success:false,error:budget.error});}
    const plan=await creatorCopilot.plan(command,req.body?.context||{});
    const billed=chargeCreatorAi(req,quote,plan.billing,'creator_copilot','Creator Copilot');
    res.json({success:true,plan,coinCost:billed.coins,...(billed.newBalance===undefined?{}:{newBalance:billed.newBalance})});
  } catch (e) { res.status(400).json({success:false,error:e.message||'Copilot không lập được kế hoạch.'}); }
});

router.post('/reference-ai/:id/prepare-source', (req,res) => {
  if (!requireCreatorUser(req,res)) return;
  let staged=null,stored=null;
  try {
    const draft=require('../services/reference-ai').getService().editable(renderUserId(req),req.params.id,req.body?.plan);
    const shared=resumableUpload.resolve(renderUserId(req),String(req.body?.sourceRef||''));
    if(!shared)throw Error('Video nguồn chưa tải xong hoặc không thuộc tài khoản.');
    staged=stagedFileFromShared(shared);if(!staged||!isVideoFile(staged))throw Error('Chọn video nguồn hợp lệ của bạn.');
    const probe=spawnSync(String(process.env.FFPROBE_PATH||'ffprobe'),['-v','error','-select_streams','v:0','-show_entries','stream=width,height:format=duration','-of','json',staged.path],{encoding:'utf8',windowsHide:true,timeout:15000,maxBuffer:128*1024});
    let info;try{info=JSON.parse(probe.stdout||'{}')}catch(_){throw Error('Không đọc được video nguồn.')}
    const duration=Number(info.format?.duration);if(probe.status!==0||!info.streams?.[0]?.width||!Number.isFinite(duration)||duration<=0)throw Error('Không đọc được video nguồn.');
    const start=Number(req.body?.trimStart||0),requestedEnd=Number(req.body?.trimEnd||duration),end=Math.min(duration,requestedEnd>0?requestedEnd:duration),span=Math.min(draft.totalSeconds,end-start);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>duration||span<draft.scenes.length*.8)throw Error('Khoảng video nguồn quá ngắn. Chọn đoạn dài hơn hoặc giảm số cảnh/thời lượng bản nháp.');
    const scenes=draft.scenes.map((scene,i)=>({...scene,seconds:scene.seconds/draft.totalSeconds*span,start:start+scene.start/draft.totalSeconds*span,end:start+scene.end/draft.totalSeconds*span,caption:scene.headline,reason:scene.visualBrief,effect:scene.cameraMove==='push_in'?'zoom_in':scene.cameraMove==='pull_out'?'zoom_out':scene.cameraMove.startsWith('pan_')?'pan':'none',useMedia:false,assetIndex:-1}));
    // The renderer has a minimum scene duration of 0.8 seconds; never silently stretch it.
    if(scenes.some(scene=>scene.end-scene.start<.799))throw Error('Có cảnh quá ngắn trên video nguồn. Hãy dùng đoạn nguồn dài hơn.');
    stored=persistUpload(staged);stored.ownerId=renderUserId(req);fs.writeFileSync(path.join(UPLOAD_DIR,stored.id+'.json'),JSON.stringify(stored),'utf8');
    return res.json({success:true,sourceId:stored.id,sourceDuration:duration,plan:{...draft,scenes,totalSeconds:span,templateId:'',referenceAIJobId:req.params.id,summary:`Storyboard ${span.toFixed(1)} giây đã được gắn vào video nguồn. Kiểm tra hình, chữ và chế độ âm thanh; TTS có chi phí riêng nếu được bật.`}});
  } catch(error) {
    if(stored)removePersisted(stored);else if(staged)cleanupTmp([staged]);
    return res.status(error.status||400).json({success:false,error:error.code?'Không chuẩn bị được video nguồn.':error.message||'Không chuẩn bị được storyboard.'});
  }
});

router.post('/scene-director/plan/quote',creatorAiLimiter,(req,res)=>{try{creatorAiQuoteResponse(req,res,sceneDirector.quotePlan(req.body||{}))}catch(e){res.status(e.status||400).json({success:false,error:e.message})}});
router.post('/scene-director/plan', creatorAiLimiter,async (req, res) => {
  try {
    const opts={article:req.body?.article,duration:req.body?.duration,ratio:req.body?.ratio,topic:req.body?.topic,brandName:req.body?.brandName,style:req.body?.style,templateIds:Array.from(TEMPLATE_IDS)};
    const quote=sceneDirector.quotePlan(opts),uid=req.user?.userId||workspacePlatform.currentUserId(req),accepted=uid?Number(quote.coins)||0:0;
    if(Number(req.body?.acceptedCoins)!==accepted)return res.status(409).json({success:false,error:'Chi phí Scene Director đã thay đổi. Lấy báo giá lại trước khi tiếp tục.'});
    if(process.env.NODE_ENV==='production'&&!uid)return res.status(401).json({success:false,error:'Đăng nhập để dùng Scene Director.'});
    if(uid&&accepted){const db=readMainDB(),user=getUser(db,uid,req.user);if(!user||user.balance<accepted)return res.status(402).json({success:false,error:'Không đủ Coin cho Scene Director.'});const budget=creatorCoinSpending.canCharge(db,uid,accepted);if(!budget.ok)return res.status(429).json({success:false,error:budget.error});}
    const templateIds = Array.from(TEMPLATE_IDS);
    const plan = await sceneDirector.makePlan({...opts,templateIds});
    const billed=chargeCreatorAi(req,quote,plan.billing,'scene_director','AI Scene Director');
    return res.json({success:true,plan,provider:plan.ai?'OpenAI':'local-fallback',coinCost:billed.coins,...(billed.newBalance===undefined?{}:{newBalance:billed.newBalance}),templatesAvailable:templateIds.length});
  } catch (e) {
    return res.status(400).json({success:false,error:e.message||'Không tạo được storyboard từ AI Scene Director.'});
  }
});

router.post('/scene-director/regenerate/quote',creatorAiLimiter,(req,res)=>{try{creatorAiQuoteResponse(req,res,sceneDirector.quoteRegenerate(req.body||{}))}catch(e){res.status(e.status||400).json({success:false,error:e.message})}});
router.post('/scene-director/regenerate', creatorAiLimiter,async (req, res) => {
  try {
    const opts={
      article:req.body?.article,
      instruction:req.body?.instruction,
      scene:req.body?.scene,
      previous:req.body?.previous,
      next:req.body?.next,
      index:req.body?.index,
      count:req.body?.count,
      duration:req.body?.duration,
    };
    const quote=sceneDirector.quoteRegenerate(opts),uid=req.user?.userId||workspacePlatform.currentUserId(req),accepted=uid?Number(quote.coins)||0:0;
    if(Number(req.body?.acceptedCoins)!==accepted)return res.status(409).json({success:false,error:'Chi phí viết lại cảnh đã thay đổi. Lấy báo giá lại trước khi tiếp tục.'});
    if(process.env.NODE_ENV==='production'&&!uid)return res.status(401).json({success:false,error:'Đăng nhập để dùng Scene Director.'});
    if(uid&&accepted){const db=readMainDB(),user=getUser(db,uid,req.user);if(!user||user.balance<accepted)return res.status(402).json({success:false,error:'Không đủ Coin để viết lại cảnh.'});const budget=creatorCoinSpending.canCharge(db,uid,accepted);if(!budget.ok)return res.status(429).json({success:false,error:budget.error});}
    const scene = await sceneDirector.regenerateScene(opts);
    const billed=chargeCreatorAi(req,quote,scene.billing,'scene_director','Viết lại cảnh · Scene Director');
    return res.json({success:true,scene,provider:scene.ai?'OpenAI':'local-fallback',coinCost:billed.coins,...(billed.newBalance===undefined?{}:{newBalance:billed.newBalance})});
  } catch (e) {
    return res.status(400).json({success:false,error:e.message||'Không regenerate được scene.'});
  }
});

router.get('/scene-director/status', (req,res) => {
  res.setHeader('Cache-Control','no-store');
  return res.json({
    success:true,
    version:'4.10.0',
    openaiReady:openai.isConfigured(),
    templatesAvailable:TEMPLATE_IDS.size,
    features:['article-to-storyboard','template-suggestion','voice-music-caption-suggestion','scene-lock','single-scene-regenerate']
  });
});

router.get('/status', (req, res) => {
  const ff = spawnSync(FFMPEG, ['-version'], { windowsHide: true, encoding: 'utf8', timeout: 5000 });
  const ffmpegReady = ff.status === 0;
  const openaiReady = openai.isConfigured();
  const templateReady = TEMPLATE_IDS.size > 0 && fs.existsSync(TEMPLATE_RENDER_SCRIPT);
  res.json({
    success: true,
    ready: openaiReady && ffmpegReady,
    provider: 'OpenAI',
    components: { openaiReady, analysisReady: openaiReady, transcriptionReady: openaiReady, renderReady: ffmpegReady, templateReady, ttsReady: openaiReady },
    templateContractsVersion: contractsVersion,
    supportedDurations: [15, 30, 60],
    supportedRatios: ['9:16','16:9','1:1','4:5'],
    note: 'OpenAI phân tích; FFmpeg chuẩn bị cảnh; Remotion dựng đúng template đã chọn.'
  });
});

router.get('/template-contract', (req, res) => {
  try {
    const templateId = templateIdFrom(req.query.templateId);
    const contract = getTemplateContract(templateId);
    if (!contract) return res.status(404).json({success:false,error:'Mẫu này chưa có chế độ chỉnh sửa khóa khung.'});
    return res.json({success:true,contract,templateData:normalizeTemplateData(templateId,{})});
  } catch (e) {
    return res.status(400).json({success:false,error:e.message || 'Không đọc được cấu hình template.'});
  }
});

let quickTemplateActive = 0;
router.post('/render-template-test', (req,res,next)=>{if(requireCreatorUser(req,res))next()}, upload.single('sourceVideo'), async (req, res) => {
  const file = req.file || null;
  if (!file) return res.status(400).json({success:false,error:'Hãy chọn ảnh hoặc video để tạo bản test.'});
  if (!isVideoFile(file) && !isImageFile(file)) { cleanupTmp([file]); return res.status(400).json({success:false,error:'Bản test chỉ nhận file ảnh hoặc video.'}); }
  if (quickTemplateActive >= 2) { cleanupTmp([file]); return res.status(429).json({success:false,error:'Đang có hai bản thử được dựng. Vui lòng chờ rồi thử lại.'}); }
  quickTemplateActive++;
  let stagedTemplateDir = '';
  try {
    const templateId = templateIdFrom(req.body.templateId);
    const templateContract = getTemplateContract(templateId);
    if (!templateContract) throw new Error('Mẫu này chưa hỗ trợ tạo nhanh không AI.');
    const requestedVersion = Number(req.body.templateContractVersion || 0);
    if (requestedVersion && requestedVersion !== Number(templateContract.version)) {
      throw new Error('Template đã được cập nhật. Hãy chọn lại mẫu trước khi tạo bản test.');
    }
    const sourceIsImage = isImageFile(file);
    let sourceDuration = sourceIsImage ? 15 : openai.probeDuration(file.path);
    let appliedTrim = null;
    if (!sourceIsImage) {
      const requestedStart = Number(req.body.trimStart);
      const requestedEnd = Number(req.body.trimEnd);
      const trimStart = Number.isFinite(requestedStart) ? Math.max(0, requestedStart) : 0;
      const trimEnd = Number.isFinite(requestedEnd) && requestedEnd > trimStart
        ? Math.min(requestedEnd, sourceDuration)
        : (trimStart > 0 ? sourceDuration : 0);
      if (trimEnd > 0 && (!sourceDuration || trimStart >= sourceDuration || trimEnd - trimStart < 0.8)) throw new Error('Khoảng cắt phải dài ít nhất 0,8 giây và nằm trong video.');
      if (trimEnd > 0 && (trimStart > 0 || trimEnd < sourceDuration - 0.05)) {
        const trimmedPath = stageTrimmedVideo(file.path, trimStart, trimEnd);
        try { fs.rmSync(file.path, { force:true }); } catch (_) {}
        file.path = trimmedPath;
        sourceDuration = trimEnd - trimStart;
        appliedTrim = { start:trimStart, end:trimEnd, duration:Number(sourceDuration.toFixed(2)) };
      }
    }
    if (!sourceDuration) throw new Error('Không đọc được media nguồn.');
    const requestedSeconds = clamp(req.body.duration, 1, 15, Math.min(8, sourceDuration));
    const duration = Math.max(0.8, Math.min(15, sourceDuration, requestedSeconds));
    const voice = String(req.body.voice || '').trim();
    const speech = [{voice, narration:String(req.body.narration || '').trim().slice(0,5000), duration}];
    const narration = require('../services/video-eleven-narration');
    if (voice && !speech[0].narration) throw new Error('Nhập lời đọc trước khi tạo video.');
    narration.check(speech);
    const templateData = normalizeTemplateData(templateId, parseJson(req.body.templateData, {}));
    const jobId = id();
    const outDir = path.join(OUTPUTS_DIR, 'video60_quick_' + jobId);
    const stagedName = process.platform==='darwin' && Number.parseInt(os.release().split('.')[0],10)<24 ? 'compat-'+jobId : jobId;
    stagedTemplateDir = path.join(TEMPLATE_PUBLIC_DIR, stagedName);
    fs.mkdirSync(outDir, {recursive:true});
    fs.writeFileSync(path.join(outDir,'.owner.json'),JSON.stringify({ownerId:String(renderUserId(req)||'')}),{mode:0o600});
    fs.mkdirSync(stagedTemplateDir, {recursive:true});
    const clipName = 'scene-001.mp4';
    const imageName = 'scene-001.jpg';
    const stagedClip = path.join(stagedTemplateDir, clipName);
    if (sourceIsImage) {
      ff([
        '-y','-loop','1','-i',file.path,'-t',duration.toFixed(3),
        '-vf',"scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,format=yuv420p",
        '-c:v','libx264','-preset','veryfast','-crf','21','-r','30','-an','-movflags','+faststart',stagedClip,
      ], Math.max(180000, duration * 15000));
    } else {
      ff([
        '-y','-i',file.path,'-t',duration.toFixed(3),
        '-map','0:v:0','-map','0:a?',
        '-c:v','libx264','-preset','veryfast','-crf','21','-r','30','-pix_fmt','yuv420p',
        '-c:a','aac','-b:a','160k','-ar','48000','-ac','2','-movflags','+faststart',stagedClip,
      ], Math.max(180000, duration * 15000));
    }
    ff(['-y','-ss',Math.min(0.15, duration / 3).toFixed(3),'-i',stagedClip,'-frames:v','1','-q:v','3',path.join(stagedTemplateDir,imageName)], 60000);
    const props = {
      templateId,
      templateContractVersion: templateContract.version,
      templateData,
      qtbPreviewFallback: true,
      scenes: [{
        headline: templateData.headline || templateContract.name,
        body: templateData.body || '',
        mediaSrc: `video60-jobs/${stagedName}/${clipName}`,
        imageSrc: `video60-jobs/${stagedName}/${imageName}`,
        durationFrames: Math.max(24, Math.round(duration * 30)),
        sceneRole: 'body',
        camera: {move:'static',intensity:0.45,anchorX:0.5,anchorY:0.5},
        motionMode: 'clean',
        transition: 'cut',
        includeMediaAudio: !sourceIsImage && hasAudioTrack(stagedClip),
      }],
    };
    const propsPath = path.join(outDir, 'template-props.json');
    const final = path.join(outDir, 'output.mp4');
    fs.writeFileSync(propsPath, JSON.stringify(props), 'utf8');
    // Dựng ở tiến trình con để trang web vẫn phản hồi khi render lâu.
    const rendered = await new Promise((resolve) => {
      const child=spawn(process.execPath,[TEMPLATE_RENDER_SCRIPT,propsPath,final],{cwd:TEMPLATE_ENGINE_DIR,windowsHide:true,stdio:['ignore','pipe','pipe']});
      let stdout='',stderr='',settled=false;
      const timer=setTimeout(()=>{try{child.kill('SIGKILL')}catch(_){};finish({status:1,stderr:'Dựng bản thử quá thời gian cho phép.'})},1800000);
      const finish=result=>{if(settled)return;settled=true;clearTimeout(timer);resolve(result)};
      child.stdout.on('data',d=>{stdout=(stdout+String(d)).slice(-12000)});
      child.stderr.on('data',d=>{stderr=(stderr+String(d)).slice(-12000)});
      child.once('error',()=>finish({status:1,stderr:'Không khởi chạy được bộ dựng.'}));
      child.once('close',code=>finish({status:code,stdout,stderr}));
    });
    if (rendered.status !== 0 || !fs.existsSync(final)) {
      const detail = String(rendered.stderr || rendered.stdout || '').split('\n').slice(-12).join(' ').slice(0,1200);
      throw new Error(`Không dựng được bản test: ${detail || 'Remotion chưa tạo file đầu ra.'}`);
    }
    if (voice) await narration.mux(final, speech);
    return res.json({
      success:true,
      url:`/outputs/video60_quick_${jobId}/output.mp4`,
      name:`qtb-template-test-${jobId}.mp4`,
      duration:Number(duration.toFixed(2)),
      trim: appliedTrim,
      templateId,
      templateContractVersion:templateContract.version,
      usedAi:Boolean(voice),
      sourceKind:sourceIsImage ? 'image' : 'video',
    });
  } catch (e) {
    return res.status(400).json({success:false,error:e.message || 'Không tạo được bản test template.'});
  } finally {
    quickTemplateActive--;
    cleanupTmp([file]);
    try { if (stagedTemplateDir && fs.existsSync(stagedTemplateDir)) fs.rmSync(stagedTemplateDir, {recursive:true,force:true}); } catch (_) {}
  }
});

router.post('/analyze-style', (req,res,next) => { if (requireCreatorUser(req,res)) next(); }, upload.single('referenceVideo'), async (req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ success:false, error:'Chưa chọn video mẫu.' });
  if (!isVideoFile(file)) { cleanupTmp([file]); return res.status(400).json({ success:false, error:'Video tham khảo phải là file video.' }); }
  const work = path.join(UPLOAD_DIR, 'work-style-' + id());let pending=null,totalCoins=0,lastBalance;
  try {
    if (!openai.isConfigured()) throw new Error('Chưa cấu hình OPENAI_API_KEY.');
    const sttQuote=require('../services/service-pricing').transcriptionQuote(openai.probeDuration(file.path));pending=reserveCreatorService(req,sttQuote.coins,'Creator · Chép lời video mẫu',`${sttQuote.minutes} phút STT`,'creator_stt');
    fs.mkdirSync(work, { recursive:true });
    const frames = openai.extractFrames(file.path, path.join(work, 'frames'), { count:8, width:576 });
    const transcript = await openai.transcribeVideoTimed(file.path, path.join(work, 'audio'));totalCoins+=pending.coins;lastBalance=pending.newBalance;pending=null;
    const learn = bools(req.body.learn);
    const images = frames.map(f => openai.imagePathToDataUrl(f.path));
    const prompt = `Bạn đang phân tích MỘT VIDEO THAM KHẢO chỉ để học CÔNG THỨC DỰNG, không sao chép nội dung, thương hiệu, logo, watermark, khuôn mặt hoặc lời thoại.\n\n` +
      `Các yếu tố người dùng muốn học: ${JSON.stringify(learn)}. Yếu tố nào false thì mô tả trung tính, không cố bắt chước.\n` +
      `Mốc frame: ${framePrompt(frames)}.\n` +
      `Transcript (có thể rút gọn): ${String(transcript.text || '').slice(0, 18000)}\n\n` +
      `Hãy suy ra nhịp cắt, hook, caption, zoom, B-roll, transition, màu, nhạc và CTA. Trả về một style preset có thể áp dụng cho video KHÁC của người dùng.`;
    const aiQuote=require('../services/service-pricing').openAiTextQuote({promptChars:prompt.length,estimatedInputTokens:50000,model:process.env.OPENAI_TEXT_MODEL||'gpt-6.2-sol',expectedOutputTokens:5000});pending=reserveCreatorService(req,aiQuote.coins,'Creator · Phân tích phong cách video',`${aiQuote.model} · tối đa 8 frame`,'creator_ai');
    const result = await openai.responsesJson({ prompt, images, schema:STYLE_SCHEMA, schemaName:'qtb_video60_style' });const settled=requestBilling.settle(pending,actualOpenAiCoins(result,aiQuote.coins));if(!settled.ok)throw Object.assign(Error(settled.error),{status:settled.status||402});totalCoins+=settled.coins;lastBalance=settled.newBalance;pending=null;
    res.json({ success:true, style:result.json, coinCost:totalCoins,newBalance:lastBalance,meta:{ duration:transcript.duration, transcriptPreview:String(transcript.text||'').slice(0,500) } });
  } catch (e) {
    if(pending)requestBilling.refund(pending,e.message);res.status(e.status||400).json({ success:false, error:e.message || 'Không phân tích được video mẫu.',coinCost:totalCoins });
  } finally {
    cleanupTmp([file]);
    try { fs.rmSync(work, { recursive:true, force:true }); } catch (_) {}
  }
});

router.post('/plan', upload.fields([{ name:'sourceVideo', maxCount:1 }, { name:'media', maxCount:20 }]), async (req, res) => {
  const mediaFiles = req.files?.media || [];
  let file = req.files?.sourceVideo?.[0] || null;
  if (!file && req.body?.sourceRef) {
    const ownerId = renderUserId(req);
    const shared = ownerId ? resumableUpload.resolve(ownerId, req.body.sourceRef) : null;
    if (!shared) { cleanupTmp(mediaFiles); return res.status(400).json({ success:false, error:'Video upload nhanh không còn hợp lệ. Hãy chọn lại file để tiếp tục.' }); }
    file = stagedFileFromShared(shared);
  }
  if (!file) { cleanupTmp(mediaFiles); return res.status(400).json({ success:false, error:'Chưa chọn video của bạn.' }); }
  if (!isVideoFile(file)) { cleanupTmp([file, ...mediaFiles]); return res.status(400).json({ success:false, error:'Video nguồn phải là file video.' }); }
  let stored = null,pending=null,totalCoins=0,lastBalance;
  const work = path.join(UPLOAD_DIR, 'work-plan-' + id());
  try {
    if (!openai.isConfigured()) throw new Error('Chưa cấu hình OPENAI_API_KEY.');
    const originalDuration = openai.probeDuration(file.path);
    const requestedStart = Number(req.body.trimStart);
    const requestedEnd = Number(req.body.trimEnd);
    const trimStart = Number.isFinite(requestedStart) ? Math.max(0, requestedStart) : 0;
    const trimEnd = Number.isFinite(requestedEnd) && requestedEnd > trimStart
      ? Math.min(requestedEnd, originalDuration || requestedEnd)
      : (trimStart > 0 && originalDuration ? originalDuration : 0);
    if (trimEnd > 0 && (!originalDuration || trimStart >= originalDuration || trimEnd - trimStart < 0.8)) throw new Error('Khoảng cắt phải dài ít nhất 0,8 giây và nằm trong video.');
    if (trimEnd > 0 && (trimStart > 0 || trimEnd < originalDuration - 0.05)) {
      const trimmedPath = stageTrimmedVideo(file.path, trimStart, trimEnd);
      try { fs.rmSync(file.path, { force:true }); } catch (_) {}
      file.path = trimmedPath;
      file.originalname = `${path.basename(file.originalname || 'video').replace(/\.[^.]+$/, '')}-cut.mp4`;
    }
    stored = persistUpload(file, renderUserId(req));
    const pricing=require('../services/service-pricing'),sttQuote=pricing.transcriptionQuote(originalDuration);pending=reserveCreatorService(req,sttQuote.coins,'Creator · Chép lời video nguồn',`${sttQuote.minutes} phút STT`,'creator_stt');
    fs.mkdirSync(work, { recursive:true });
    const transcript = await openai.transcribeVideoTimed(stored.path, path.join(work, 'audio'));totalCoins+=pending.coins;lastBalance=pending.newBalance;pending=null;
    const frames = openai.extractFrames(stored.path, path.join(work, 'frames'), { count:10, width:576 });
    const mediaPreviews = buildMediaPreviews(mediaFiles, path.join(work, 'media-previews'), 12);
    const images = [
      ...frames.map(f => openai.imagePathToDataUrl(f.path)),
      ...mediaPreviews.map(x => x.dataUrl),
    ];
    const target = clamp(req.body.duration, 15, 60, 60);
    const ratio = ['9:16','16:9','1:1','4:5'].includes(req.body.ratio) ? req.body.ratio : '9:16';
    const similarity = clamp(req.body.similarity, 0, 100, 70);
    const templateId = templateIdFrom(req.body.templateId);
    const templateLock = templateLockFor(templateId);
    const templateContract = getTemplateContract(templateId);
    const requestedTemplateData = parseJson(req.body.templateData, {});
    const templateDataDirty = parseJson(req.body.templateDataDirty, {});
    const style = parseJson(req.body.style, {});
    const creator = parseJson(req.body.creatorOptions, {});
    const outputRhythm = outputDirector.templateRhythm(templateId, String(creator?.pace || req.body.pace || 'medium'));
    const creatorProjectId = creatorAssets.safeProjectId(req.body.projectId);
    const bodyNames = parseJson(req.body.assetNames, []).slice(0, 20).map(String);
    const assetNames = (mediaFiles.length ? mediaFiles.map(f => String(f.originalname || 'media')) : bodyNames).slice(0,20);
    const mediaMode = ['off','auto','prefer'].includes(String(req.body.mediaMode || '')) ? String(req.body.mediaMode) : 'auto';
    const mediaMap = mediaPreviews.length
      ? `Sau ${frames.length} ảnh frame của video nguồn, các ảnh tiếp theo là preview media người dùng theo mapping: ${mediaPreviews.map((x,j)=>`ảnh input ${frames.length+j+1} = media index ${x.index} (${x.name})`).join('; ')}.`
      : 'Không có preview media riêng để xem.';
    const mediaInstruction = mediaMode === 'off'
      ? 'KHÔNG chèn media: mọi scene phải useMedia=false, assetIndex=-1.'
      : mediaMode === 'prefer'
        ? 'ƯU TIÊN dùng media người dùng ở các đoạn phù hợp, nhưng không ép dùng sai ngữ cảnh.'
        : 'Tự quyết định dùng media người dùng khi nó thật sự phù hợp nội dung.';
    const prompt = `Bạn là editor tạo short video. Hãy chọn các đoạn hay nhất từ VIDEO CỦA NGƯỜI DÙNG để tạo clip khoảng ${target} giây, tỉ lệ ${ratio}.\n` +
      `Không bịa timestamp ngoài video; duration nguồn khoảng ${transcript.duration.toFixed(2)} giây. Các scene không được chồng nhau và nên theo thứ tự thời gian.\n` +
      `Template bắt buộc giữ đúng khi render: ${templateId || 'không chọn template cố định'}.\n` +
      (templateId ? `KHÓA TEMPLATE: headline tối đa hook/body/ending = ${JSON.stringify(templateLock.headlineMax)} ký tự; nội dung phụ tối đa = ${JSON.stringify(templateLock.bodyMax)} ký tự; thời lượng tối thiểu mỗi vai trò = ${JSON.stringify(templateLock.minSceneSeconds)} giây; camera chỉ được chọn trong ${JSON.stringify(templateLock.allowedCameraMoves)}; transition chỉ được chọn trong ${JSON.stringify(templateLock.allowedTransitions)}. Không viết dài hơn hoặc cắt ngắn hơn vì sẽ phá bố cục/animation.\n` : '') +
      `Phong cách áp dụng (chỉ là cách dựng, không copy nội dung người khác): ${JSON.stringify(style).slice(0,9000)}\n` +
      `Yêu cầu sáng tạo của người dùng: ${JSON.stringify(creator).slice(0,7000)}\n` +
      (creator.article ? `Ý tưởng/bài viết bổ sung để ưu tiên góc kể chuyện (không bịa timestamp): ${String(creator.article).slice(0,12000)}\n` : '') +
      (creator.directorPlan ? `AI Scene Director đã đề xuất storyboard/nhịp kể. Dùng như định hướng sáng tạo nhưng timestamp vẫn PHẢI dựa trên video nguồn: ${JSON.stringify(creator.directorPlan).slice(0,14000)}\n` : '') +
      (creator.localScenePlan ? `Smart Scene Builder local đã chia cấu trúc video. Ưu tiên bám thứ tự, headline, nhịp, layout, assetHint và template gợi ý của kế hoạch này; timestamp vẫn PHẢI dựa trên video nguồn và không được bịa: ${JSON.stringify(creator.localScenePlan).slice(0,14000)}\n` : '') +
      (creator.brandName ? `Tên kênh/thương hiệu để định hướng CTA/caption: ${String(creator.brandName).slice(0,120)}\n` : '') +
      `Mức bám phong cách: ${similarity}/100.\n` +
      `Media người dùng: ${assetNames.length ? assetNames.map((n,i)=>`${i}:${n}`).join(', ') : 'không có'}. ${mediaInstruction}\n${mediaMap}\n` +
      `Nếu useMedia=true thì assetIndex phải đúng index trong danh sách media. Nếu không dùng thì assetIndex=-1.\n` +
      `Transcript có timestamp: ${JSON.stringify((transcript.segments || []).slice(0,900)).slice(0,28000)}\n` +
      `Frame video nguồn: ${framePrompt(frames)}.\n` +
      `Mỗi scene tối thiểu 1.2 giây, tối đa 12 giây. Tổng scene cố gắng trong khoảng ${Math.max(8,target-3)}-${target+2} giây. Caption ngắn, dễ đọc, dựa đúng lời/nội dung thật.\n` +
      `Hãy làm như một Camera Director: scene đầu là hook, scene cuối là ending, còn lại là body. ${outputDirector.rhythmInstruction(templateId, outputRhythm.pace)} Cắt ở ranh giới ý/lời nói tự nhiên, ưu tiên hard cut sạch khi không có lý do chuyển cảnh; fade chỉ dùng khi đổi nhịp/chủ đề; slide cho tiến trình/đối chiếu; zoom/whip chỉ khi nội dung thật sự có cú nhấn. Mỗi scene chọn cameraMove phù hợp nội dung, cameraIntensity từ 0.2 đến 1.0, anchorX/anchorY từ 0 đến 1 để giữ chủ thể trong khung. Tránh lặp cùng cameraMove quá 2 cảnh liên tiếp; xen static/push/pan nhẹ để hình có nhịp nhưng không gây chóng mặt. B-roll phải khớp đúng CÂU đang nói (chủ thể + hành động + bối cảnh), không chỉ khớp chủ đề chung; ưu tiên asset khác nhau giữa các cảnh liền nhau.`;
    const aiQuote=pricing.openAiTextQuote({promptChars:prompt.length,estimatedInputTokens:90000,model:process.env.OPENAI_TEXT_MODEL||'gpt-6.2-sol',expectedOutputTokens:12000});pending=reserveCreatorService(req,aiQuote.coins,'Creator · Phân tích và lập storyboard',`${aiQuote.model} · video + frame`,'creator_ai');
    const result = await openai.responsesJson({ prompt, images, schema:PLAN_SCHEMA, schemaName:'qtb_video60_plan' });const settled=requestBilling.settle(pending,actualOpenAiCoins(result,aiQuote.coins));if(!settled.ok)throw Object.assign(Error(settled.error),{status:settled.status||402});totalCoins+=settled.coins;lastBalance=settled.newBalance;pending=null;
    const plan = result.json;
    plan.templateId = templateId;
    plan.scenes = (plan.scenes || []).map(s => ({
      ...s,
      start: clamp(s.start, 0, Math.max(0, transcript.duration - 0.1), 0),
      end: clamp(s.end, 0.1, transcript.duration, 0.1),
      assetIndex: Number.isInteger(s.assetIndex) ? s.assetIndex : -1,
      cameraMove: templateLock.allowedCameraMoves.includes(s.cameraMove) ? s.cameraMove : (templateLock.cameraByRole?.body || fallbackCamera(s.effect)),
      cameraIntensity: clamp(s.cameraIntensity, 0.2, 1, 0.65),
      anchorX: clamp(s.anchorX, 0, 1, 0.5),
      anchorY: clamp(s.anchorY, 0, 1, 0.5),
      motionMode: MOTION_MODES.has(s.motionMode) ? s.motionMode : 'clean',
      transition: templateLock.allowedTransitions.includes(s.transition) ? s.transition : (templateLock.transitionByRole?.body || 'cut'),
    })).filter(s => s.end - s.start >= 0.8).sort((a,b)=>a.start-b.start);
    let running = 0;
    plan.scenes = plan.scenes.filter(s => {
      const d = s.end-s.start;
      if (running >= target+2) return false;
      if (running+d > target+2) s.end = s.start + Math.max(0.8, target+2-running);
      if (s.assetIndex < 0 || s.assetIndex >= assetNames.length || mediaMode === 'off') { s.useMedia = false; s.assetIndex = -1; }
      running += s.end-s.start;
      return true;
    });
    plan.scenes = plan.scenes.map((scene, index, scenes) => ({
      ...scene,
      sceneRole: index === 0 ? 'hook' : index === scenes.length - 1 ? 'ending' : 'body',
      cameraMove: templateLock.allowedCameraMoves.includes(scene.cameraMove) ? scene.cameraMove : templateLock.cameraByRole[index === 0 ? 'hook' : index === scenes.length - 1 ? 'ending' : 'body'],
      transition: templateLock.allowedTransitions.includes(scene.transition) ? scene.transition : templateLock.transitionByRole[index === 0 ? 'hook' : index === scenes.length - 1 ? 'ending' : 'body'],
    }));
    plan.scenes = outputDirector.snapCutsToTranscript(plan.scenes, transcript.segments || [], {pace:outputRhythm.pace, minDuration:0.8});
    plan.scenes = outputDirector.polishPlan(plan.scenes, {templateId, pace:outputRhythm.pace, profile:outputRhythm, allowedTransitions:templateLock.allowedTransitions, allowedCameraMoves:templateLock.allowedCameraMoves});
    // v10.35: carry persistent Asset Library matches from local scene planning into the
    // timestamp-grounded AI storyboard. Asset ids are accepted only when they resolve
    // inside the same project; we align proportionally because AI may merge/split scenes.
    const localAssetScenes = Array.isArray(creator?.localScenePlan?.scenes) ? creator.localScenePlan.scenes : [];
    if (creatorProjectId && mediaMode !== 'off' && localAssetScenes.length) {
      plan.scenes = plan.scenes.map((scene,index,scenes) => {
        const sourceIndex = scenes.length <= 1 || localAssetScenes.length <= 1 ? 0 : Math.round(index * (localAssetScenes.length - 1) / (scenes.length - 1));
        const local = localAssetScenes[sourceIndex] || {};
        const assetId = creatorAssets.safeAssetId(local.assetId);
        if (!assetId || !creatorAssets.resolve(creatorProjectId,assetId)) return scene;
        const t = local.assetTransform && typeof local.assetTransform === 'object' ? local.assetTransform : {};
        const motion = ['static','zoom_in','zoom_out','pan_left','pan_right'].includes(String(t.motion||'')) ? String(t.motion) : 'static';
        return {...scene,assetId,assetTransform:{fit:['fit','fill'].includes(String(t.fit||''))?String(t.fit):'fill',zoom:clamp(t.zoom,0.8,1.6,1),anchorX:clamp(t.anchorX,0,1,0.5),anchorY:clamp(t.anchorY,0,1,0.5),motion},assetMatchSource:String(local.assetMatchSource||'smart-local').slice(0,40)};
      });
    }
    // v10.36: carry Visual DNA to every timestamp-grounded scene. Color grade is applied
    // by the FFmpeg renderer to both source footage and persistent assets; crop/motion only
    // affects persistent asset scenes. Subject terms are metadata hints, never face identity.
    const rawVisualDNA = creator?.localScenePlan?.visualDNA && typeof creator.localScenePlan.visualDNA === 'object' ? creator.localScenePlan.visualDNA : null;
    if (rawVisualDNA && rawVisualDNA.enabled !== false && localAssetScenes.length) {
      const allowedGrades = new Set(['qtb','warm','cool','vintage','clean','dramatic']);
      const grade = allowedGrades.has(String(rawVisualDNA.grade||'')) ? String(rawVisualDNA.grade) : 'clean';
      const cropPolicy = ['fit','fill'].includes(String(rawVisualDNA.cropPolicy||'')) ? String(rawVisualDNA.cropPolicy) : 'fill';
      const subjectTerms = (Array.isArray(rawVisualDNA.subjectTerms) ? rawVisualDNA.subjectTerms : []).map(x=>String(x||'').replace(/[^a-zA-Z0-9 _-]/g,'').trim()).filter(Boolean).slice(0,3);
      plan.visualDNA = {version:1,grade,cropPolicy,motionFamily:String(rawVisualDNA.motionFamily||'static').slice(0,24),subjectTerms,source:'visual-dna-v1036'};
      plan.scenes = plan.scenes.map((scene,index,scenes) => {
        const sourceIndex = scenes.length <= 1 || localAssetScenes.length <= 1 ? 0 : Math.round(index * (localAssetScenes.length - 1) / (scenes.length - 1));
        const local = localAssetScenes[sourceIndex] || {};
        const localVC = local.visualConsistency && typeof local.visualConsistency === 'object' ? local.visualConsistency : {};
        const localGrade = allowedGrades.has(String(localVC.grade||'')) ? String(localVC.grade) : grade;
        return {...scene,visualConsistency:{version:1,grade:localGrade,cropPolicy,subjectTerms,source:'visual-dna-v1036'}};
      });
    }
    plan.scenes = plan.scenes.map(scene => ({
      ...scene,
      caption: limitTemplateText(scene.caption, templateLock.headlineMax[scene.sceneRole]),
      reason: limitTemplateText(scene.reason, templateLock.bodyMax[scene.sceneRole]),
      effect: fallbackEffect(scene.cameraMove),
    }));
    plan.templateLock = templateId ? {
      version: TEMPLATE_LOCKS.version || 1,
      headlineMax: templateLock.headlineMax,
      bodyMax: templateLock.bodyMax,
      minSceneSeconds: templateLock.minSceneSeconds,
      allowedCameraMoves: templateLock.allowedCameraMoves,
      allowedTransitions: templateLock.allowedTransitions,
      motionMode: templateLock.motionMode,
      roleVariants: templateLock.roleVariants,
      outputRhythm,
      locked: true,
    } : null;
    if (templateContract) {
      const templateDataSeed = {...requestedTemplateData};
      if (!templateDataDirty.headline) templateDataSeed.headline = plan.title || requestedTemplateData.headline;
      if (!templateDataDirty.publisher && creator.brandName) templateDataSeed.publisher = creator.brandName;
      plan.templateContract = {
        id: templateContract.id,
        version: templateContract.version,
        layoutMode: templateContract.layoutMode,
        width: templateContract.width,
        height: templateContract.height,
        locked: true,
      };
      plan.templateData = normalizeTemplateData(templateId, templateDataSeed);
    }
    plan.totalSeconds = Number(running.toFixed(2));
    res.json({ success:true, sourceId:stored.id, sourceName:stored.originalName, plan, coinCost:totalCoins,newBalance:lastBalance,transcriptPreview:String(transcript.text||'').slice(0,700), sourceDuration:transcript.duration, mediaAnalyzed:mediaPreviews.length, trim:trimEnd > 0 ? {start:trimStart,end:trimEnd,duration:Number((trimEnd-trimStart).toFixed(2))} : null });
  } catch (e) {
    if(pending)requestBilling.refund(pending,e.message);if (stored) removePersisted(stored);
    else if (file?.path && fs.existsSync(file.path)) try { fs.unlinkSync(file.path); } catch (_) {}
    res.status(e.status||400).json({ success:false, error:e.message || 'Không tạo được kế hoạch dựng.',coinCost:totalCoins });
  } finally {
    cleanupTmp(mediaFiles);
    try { fs.rmSync(work, { recursive:true, force:true }); } catch (_) {}
  }
});

function ratioSize(ratio) { return renderProfile.ratioSize(ratio, false); }
function escapeSrtText(s) { return String(s || '').replace(/\r?\n/g, ' ').trim(); }
function srtTime(sec) {
  let ms = Math.max(0, Math.round(Number(sec || 0) * 1000));
  const h = Math.floor(ms/3600000); ms%=3600000; const m=Math.floor(ms/60000); ms%=60000; const s=Math.floor(ms/1000); const x=ms%1000;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(x).padStart(3,'0')}`;
}
function ff(args, timeout=300000, cwd=null) {
  const r = spawnSync(FFMPEG, args, { windowsHide:true, encoding:'utf8', timeout, ...(cwd ? { cwd } : {}) });
  if (r.status !== 0) throw new Error('FFmpeg lỗi: ' + String(r.stderr || '').split('\n').slice(-8).join(' ').slice(0,900));
}
const sceneRenderer=require('../services/creator-scene-renderer');
function makeScene(args){return sceneRenderer.makeScene({...args,ff,hasAudioTrack})}
function subtitleStyle(style, ratio) {
  const pos = String(style?.captionPosition || 'bottom');
  const alignment = pos === 'top' ? 8 : pos === 'center' ? 5 : 2;
  const caption = String(style?.captionStyle || '').toLowerCase();
  const fontSize = ratio === '16:9' ? 22 : ratio === '1:1' ? 20 : 18;
  const bold = /(bold|headline|viral|emotional)/.test(caption) ? 1 : 0;
  const marginV = pos === 'top' ? 55 : pos === 'center' ? 20 : 70;
  return `FontName=Arial,FontSize=${fontSize},Bold=${bold},PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3,Outline=1,Shadow=0,Alignment=${alignment},MarginV=${marginV}`;
}

function creatorSourceInfo(file){try{const r=spawnSync(String(process.env.FFPROBE_PATH||'ffprobe'),['-v','error','-show_entries','format=duration:stream=codec_type,width,height','-of','json',file],{encoding:'utf8',windowsHide:true,timeout:12000,maxBuffer:128*1024}),d=JSON.parse(r.stdout||'{}');return {ready:r.status===0&&d.streams?.some(s=>s.codec_type==='video'&&s.width>0&&s.height>0),duration:Number(d.format?.duration)||0}}catch(_){return {ready:false,duration:0}}}
router.post('/creator-check',require('../services/security').createRateLimiter({windowMs:60000,max:6}),(req,res)=>{
 if(!requireCreatorUser(req,res))return;const source=readUpload(req.body?.sourceId);if(!source||source.ownerId!==renderUserId(req))return res.status(404).json({success:false,error:'Nguồn dựng chưa sẵn sàng hoặc không thuộc tài khoản.'});
 try{const plan=req.body?.plan,suite=req.body?.creatorSuite||{},assets=Array.isArray(req.body?.assets)?req.body.assets:[];
  const sourceInfo=creatorSourceInfo(source.path);const result=creatorCheck.inspect({plan,sourceDuration:sourceInfo.duration,sourceReady:sourceInfo.ready,assets,suite});
  if(suite.subtitles?.sync==='manual')try{subtitleCues.normalize(suite.subtitles.cues,result.duration)}catch(e){result.ready=false;result.issues.push({level:'error',code:'manual-captions',message:e.message})}
  if(req.body?.scanBlack===true){const r=spawnSync(FFMPEG,['-hide_banner','-i',source.path,'-t','8','-vf','scale=160:-2,blackdetect=d=0.3:pix_th=0.05','-an','-f','null','-'],{encoding:'utf8',timeout:12000,maxBuffer:256*1024,windowsHide:true});if(r.status===0&&/black_start:/.test(r.stderr))result.issues.push({level:'warning',code:'dark-source',message:'Có đoạn tối trong 8 giây đầu nguồn. Xem bản test để kiểm tra; chưa quét toàn bộ video.'});else if(r.status!==0)result.issues.push({level:'warning',code:'scan-unavailable',message:'Chưa quét được đoạn tối; kiểm tra hình trong bản test.'})}
  res.json({success:true,...result,coinCost:0,costNote:'Kiểm tra kỹ thuật được miễn phí. Khi tạo giọng đọc, phân tích AI hoặc xuất video, Coin sẽ được báo và trừ theo mức của từng dịch vụ.'});
 }catch(e){res.status(400).json({success:false,error:'Không kiểm tra được bản dựng.'})}
});

router.post('/render', upload.array('media', 20), async (req, res) => {
  const mediaFiles = req.files || [];
  const source = readUpload(req.body.sourceId);
  const plan = parseJson(req.body.plan, null);
  const style = parseJson(req.body.style, {});
  let templateId = '';
  try { templateId = templateIdFrom(req.body.templateId || plan?.templateId); }
  catch (e) { cleanupTmp(mediaFiles); return res.status(400).json({success:false,error:e.message}); }
  const ratio = templateId ? '9:16' : (['9:16','16:9','1:1','4:5'].includes(req.body.ratio) ? req.body.ratio : '9:16');
  const templateLock = templateLockFor(templateId);
  const templateContract = getTemplateContract(templateId);
  const requestedContractVersion = Number(req.body.templateContractVersion || plan?.templateContract?.version || 0);
  if (templateContract && requestedContractVersion && requestedContractVersion !== Number(templateContract.version)) {
    cleanupTmp(mediaFiles);
    return res.status(409).json({success:false,error:'Template đã được cập nhật. Hãy chọn lại mẫu trước khi xuất video.'});
  }
  const templateData = normalizeTemplateData(templateId, parseJson(req.body.templateData, plan?.templateData || {}));
  const previewSeconds = clamp(req.body.previewSeconds, 0, 15, 0);
  if (!source) { cleanupTmp(mediaFiles); return res.status(400).json({success:false,error:'Video nguồn đã hết phiên. Hãy tạo kế hoạch lại.'}); }
  if (!plan || !Array.isArray(plan.scenes) || !plan.scenes.length) { cleanupTmp(mediaFiles); return res.status(400).json({success:false,error:'Chưa có storyboard để render.'}); }
  const jobId = id();let renderBilling=null,renderStarted=false;
  const outDir = path.join(OUTPUTS_DIR, 'video60_' + jobId);
  const stagedTemplateDir = path.join(TEMPLATE_PUBLIC_DIR, jobId);
  fs.mkdirSync(outDir, { recursive:true });
  const assets = [];
  try {
    for (const f of mediaFiles) assets.push({ path:f.path, mime:f.mimetype, name:f.originalname, size:f.size || 0 });
    const sourceInfo=creatorSourceInfo(source.path);const checked=creatorCheck.inspect({plan,sourceReady:sourceInfo.ready,sourceDuration:sourceInfo.duration,assets});if(!checked.ready)throw Error(checked.issues.filter(i=>i.level==='error').map(i=>i.message).join(' '));
    const renderQuote=require('../services/service-pricing').localRenderQuote(previewSeconds>0?previewSeconds:checked.duration);renderBilling=requestBilling.reserve(req,{amount:renderQuote.coins,feature:'creator_render',title:'Creator · Xuất video',note:`${renderQuote.minutes} phút tính phí render · ${templateId||'tự do'}`,sourceId:`creator_render_${jobId}`});if(!renderBilling.ok)throw Object.assign(Error(renderBilling.error),{status:renderBilling.status});renderStarted=true;
    const isPreview = previewSeconds > 0;
    const size = renderProfile.ratioSize(ratio, isPreview);
    const sceneFiles = [];
    let cacheReused = 0;
    const renderedScenes = [];
    let timeline = 0;
    const srt = [];
    for (let i=0; i<Math.min(18,plan.scenes.length); i+=1) {
      if (previewSeconds > 0 && timeline >= previewSeconds - 0.01) break;
      const scene = {...plan.scenes[i]};
      const originalDuration = Math.max(0.8, Number(scene.end)-Number(scene.start));
      if (previewSeconds > 0) scene.end = Number(scene.start) + Math.min(originalDuration, previewSeconds - timeline);
      const out = path.join(outDir, `scene-${String(i+1).padStart(3,'0')}.mp4`);
      const asset = scene.useMedia && Number.isInteger(scene.assetIndex) && scene.assetIndex >= 0 ? assets[scene.assetIndex] : null;
      const cacheKey = crypto.createHash('sha256').update(JSON.stringify({renderProfile:renderProfile.VERSION,size,preview:isPreview,sourceId:source.id,scene,ratio,style,asset:asset?{name:asset.name,size:asset.size,mime:asset.mime}:null})).digest('hex');
      const cachedScene = path.join(SCENE_CACHE_DIR, cacheKey + '.mp4');
      if (fs.existsSync(cachedScene)) { fs.copyFileSync(cachedScene, out); cacheReused += 1; }
      else { makeScene({ sourcePath:source.path, asset, scene, outPath:out, size, style, preview:isPreview }); try { fs.copyFileSync(out,cachedScene); } catch (_) {} }
      sceneFiles.push(out);
      renderedScenes.push(scene);
      const dur = Math.max(0.8, Number(scene.end)-Number(scene.start));
      if (escapeSrtText(scene.caption)) srt.push(`${srt.length+1}\n${srtTime(timeline)} --> ${srtTime(timeline+dur)}\n${escapeSrtText(scene.caption)}`);
      timeline += dur;
    }
    if (!sceneFiles.length) throw new Error('Không có scene hợp lệ để render.');
    const final = path.join(outDir,'output.mp4');
    if (templateId) {
      fs.mkdirSync(stagedTemplateDir, { recursive:true });
      const templateMedia = require('../services/creator-scene-join').prepare({files:sceneFiles,scenes:plan.scenes.slice(0,sceneFiles.length),style,dir:outDir,ff,preview:isPreview});
    const templateScenes = templateMedia.map((scenePath, index) => {
        const clipName = `scene-${String(index+1).padStart(3,'0')}.mp4`;
        const imageName = `scene-${String(index+1).padStart(3,'0')}.jpg`;
        fs.copyFileSync(scenePath, path.join(stagedTemplateDir, clipName));
        ff(['-y','-ss','0.15','-i',scenePath,'-frames:v','1','-q:v','3',path.join(stagedTemplateDir,imageName)], 60000);
        const scene = renderedScenes[index] || {};
        return {
          headline: limitTemplateText(scene.caption || plan.title || `Cảnh ${index+1}`, templateLock.headlineMax[scene.sceneRole] || 72),
          body: limitTemplateText(scene.reason || plan.summary || '', templateLock.bodyMax[scene.sceneRole] || 165),
          mediaSrc: `video60-jobs/${jobId}/${clipName}`,
        cameraBaked: true,
          imageSrc: `video60-jobs/${jobId}/${imageName}`,
          durationFrames: Math.max(24, Math.round((Number(scene.end)-Number(scene.start))*30)),
          sceneRole: ['hook','body','ending'].includes(scene.sceneRole) ? scene.sceneRole : (index === 0 ? 'hook' : index === sceneFiles.length - 1 ? 'ending' : 'body'),
          camera: {
            move: templateLock.allowedCameraMoves.includes(scene.cameraMove) ? scene.cameraMove : (templateLock.cameraByRole?.[scene.sceneRole] || fallbackCamera(scene.effect)),
            intensity: clamp(scene.cameraIntensity, 0.2, 1, 0.65),
            anchorX: clamp(scene.anchorX, 0, 1, 0.5),
            anchorY: clamp(scene.anchorY, 0, 1, 0.5),
          },
          motionMode: templateId.startsWith('news/') ? (templateLock.motionMode || 'clean') : (MOTION_MODES.has(scene.motionMode) ? scene.motionMode : templateLock.motionMode || 'cinematic'),
          transition: templateLock.allowedTransitions.includes(scene.transition) ? scene.transition : (templateLock.transitionByRole?.[scene.sceneRole] || (index === 0 ? 'fade' : 'cut')),
        };
      });
      const propsPath = path.join(outDir, 'template-props.json');
      fs.writeFileSync(propsPath, JSON.stringify({
        templateId,
        templateContractVersion: templateContract?.version || null,
        templateData,
        scenes:templateScenes,
      }), 'utf8');
      const rendered = spawnSync(process.execPath, [TEMPLATE_RENDER_SCRIPT, propsPath, final], {
        cwd:TEMPLATE_ENGINE_DIR, windowsHide:true, encoding:'utf8', timeout:1800000,
      });
      if (rendered.status !== 0 || !fs.existsSync(final)) {
        const detail = String(rendered.stderr || rendered.stdout || '').split('\n').slice(-12).join(' ').slice(0,1200);
        throw new Error(`Không dựng được template ${templateId}: ${detail || 'Remotion chưa tạo file đầu ra.'}`);
      }
    } else {
      const joined=path.join(outDir,'joined.mp4');
      require('../services/creator-scene-join').join({files:sceneFiles,scenes:plan.scenes.slice(0,sceneFiles.length),style,outPath:joined,ff,preview:isPreview});
      if (srt.length) {
        const srtPath = path.join(outDir,'captions.srt'); fs.writeFileSync(srtPath,srt.join('\n\n')+'\n','utf8');
        const force = subtitleStyle(style, ratio);
        ff(['-y','-i','joined.mp4','-vf',`subtitles=captions.srt:force_style='${force}'`,...renderProfile.x264Args({preview:isPreview}),'-c:a','copy','-movflags','+faststart','output.mp4'], 600000, outDir);
      } else fs.copyFileSync(joined, final);
    }
    if (!fs.existsSync(final)) throw new Error('FFmpeg chưa tạo được file output.mp4.');
    res.json({ success:true, url:`/outputs/video60_${jobId}/output.mp4`, name:`${previewSeconds > 0 ? 'qtb-preview' : 'qtb-video60'}-${jobId}.mp4`, duration:Number(timeline.toFixed(2)), scenes:sceneFiles.length, cacheReused, preview:previewSeconds > 0, templateId:templateId || null, templateContractVersion:templateContract?.version || null, renderProfile:renderProfile.VERSION, resolution:`${size[0]}x${size[1]}`, quality:isPreview?'preview':'final-hq',coinCost:renderBilling?.coins||0,newBalance:renderBilling?.newBalance });
  } catch (e) {
    if(renderBilling&&!renderStarted)requestBilling.refund(renderBilling,e.message);res.status(e.status||400).json({ success:false, error:e.message || 'Render Video 60s thất bại.',coinCost:renderStarted?renderBilling?.coins||0:0 });
  } finally {
    cleanupTmp(mediaFiles);
    try { if (fs.existsSync(stagedTemplateDir)) fs.rmSync(stagedTemplateDir, {recursive:true,force:true}); } catch (_) {}
  }
});


// ---- Creator Render Center v3.30: asynchronous production jobs + preflight ----
const CREATOR_RENDER_JOB_DIR = path.join(DATA_ROOT, 'creator-render-jobs');
const CREATOR_RENDER_WORKER = path.resolve(__dirname, '..', 'workers', 'video60-render-job.js');
const CREATOR_QUALITY_GATE_WORKER = path.resolve(__dirname, '..', '..', 'scripts', 'creator-quality-gate-job.js');
const CREATOR_RENDER_QUEUE_STATE_FILE = path.join(CREATOR_RENDER_JOB_DIR, '_queue-state.json');
const CREATOR_RENDER_CONCURRENCY_MAX = Math.max(1, Math.min(6, Number(process.env.QTB_CREATOR_MAX_CONCURRENCY || 3) || 3));
const CREATOR_RENDER_QUEUE_MAX = Math.max(5, Math.min(500, Number(process.env.QTB_CREATOR_QUEUE_MAX || 80) || 80));
const CREATOR_ASSET_MAX_COUNT = Math.max(20, Math.min(1000, Number(process.env.QTB_CREATOR_ASSET_MAX_COUNT || 240) || 240));
const CREATOR_ASSET_MAX_BYTES = Math.max(512*1024*1024, Math.min(100*1024*1024*1024, Number(process.env.QTB_CREATOR_ASSET_MAX_BYTES || 12*1024*1024*1024) || 12*1024*1024*1024));
const creatorRenderProcesses = new Map();
const creatorQualityProcesses = new Map();
// Workers may survive a web-server restart (especially detached POSIX workers). Track
// those PIDs separately so concurrency/cancel controls remain truthful after recovery.
const creatorRecoveredWorkers = new Map();
const creatorRenderQueue = [];
fs.mkdirSync(CREATOR_RENDER_JOB_DIR, {recursive:true});
const initialCreatorQueueState = (() => {
  try { return JSON.parse(fs.readFileSync(CREATOR_RENDER_QUEUE_STATE_FILE,'utf8')); }
  catch (_) { return {}; }
})();
let creatorRenderConcurrency = Math.max(1, Math.min(CREATOR_RENDER_CONCURRENCY_MAX, Number(initialCreatorQueueState.concurrency || process.env.QTB_CREATOR_RENDER_CONCURRENCY || 1) || 1));
let creatorRenderQueuePaused = Boolean(initialCreatorQueueState.paused);
function persistCreatorQueueState() {
  try {
    const tmp = `${CREATOR_RENDER_QUEUE_STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({paused:creatorRenderQueuePaused,concurrency:creatorRenderConcurrency,order:creatorRenderQueue.slice(),updatedAt:Date.now()},null,2),'utf8');
    fs.renameSync(tmp, CREATOR_RENDER_QUEUE_STATE_FILE);
  } catch (_) {}
}
function creatorRecoveredActiveCount() {
  let count = 0;
  for (const [jobId,pid] of creatorRecoveredWorkers) {
    const status = readCreatorRenderStatus(jobId);
    if (status?.status === 'running' && Number(status.workerPid) === Number(pid) && creatorPidAlive(pid)) count += 1;
  }
  return count;
}
function creatorActiveWorkerCount() { return creatorRenderProcesses.size + creatorRecoveredActiveCount(); }
function creatorQueueSummary() {
  return {active:creatorActiveWorkerCount(),queued:creatorRenderQueue.length,concurrency:creatorRenderConcurrency,maxConcurrency:CREATOR_RENDER_CONCURRENCY_MAX,maxQueue:CREATOR_RENDER_QUEUE_MAX,paused:creatorRenderQueuePaused,recovered:creatorRecoveredActiveCount()};
}

function creatorRenderJobDir(jobId) {
  const safe = safeId(jobId);
  return safe ? path.join(CREATOR_RENDER_JOB_DIR, safe) : '';
}
function creatorRenderStatusPath(jobId) {
  const dir = creatorRenderJobDir(jobId);
  return dir ? path.join(dir, 'status.json') : '';
}
function creatorRenderSpecPath(jobId) {
  const dir = creatorRenderJobDir(jobId);
  return dir ? path.join(dir, 'spec.json') : '';
}
function readCreatorRenderStatus(jobId) {
  const file = creatorRenderStatusPath(jobId);
  if (!file || !fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file,'utf8')); } catch (_) { return null; }
}
function writeCreatorRenderStatus(jobId, patch = {}, logMessage = '', level = 'info') {
  const file = creatorRenderStatusPath(jobId);
  if (!file) return null;
  const current = readCreatorRenderStatus(jobId) || {id:jobId,status:'queued',progress:0,logs:[]};
  const now = Date.now();
  const next = {...current,...patch,id:jobId,updatedAt:now};
  if (logMessage) {
    const logs = Array.isArray(next.logs) ? next.logs.slice(-99) : [];
    logs.push({at:now,level,message:String(logMessage).slice(0,800)});
    next.logs = logs;
  }
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next,null,2),'utf8');
  fs.renameSync(tmp,file);
  return next;
}
function creatorQueuePosition(jobId) {
  const idx = creatorRenderQueue.indexOf(jobId);
  return idx >= 0 ? idx + 1 : null;
}
function publicCreatorRenderStatus(status) {
  if (!status) return null;
  const position = status.status === 'queued' ? creatorQueuePosition(status.id) : null;
  return {...status, queuePosition:position, workerPid:undefined};
}

function normalizeCreatorClientRequestId(value) {
  const clean = String(value || '').trim();
  return /^[a-zA-Z0-9:_-]{8,120}$/.test(clean) ? clean : '';
}
function findCreatorRenderByClientRequest(ownerId, clientRequestId) {
  if (!ownerId || !clientRequestId) return null;
  try {
    const rows = [];
    for (const ent of fs.readdirSync(CREATOR_RENDER_JOB_DIR,{withFileTypes:true})) {
      if (!ent.isDirectory() || !safeId(ent.name)) continue;
      const st = readCreatorRenderStatus(ent.name);
      if (!st) continue;
      if (String(st.ownerId || '') !== String(ownerId)) continue;
      if (String(st.clientRequestId || '') !== String(clientRequestId)) continue;
      rows.push(st);
    }
    rows.sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
    return rows[0] || null;
  } catch (_) { return null; }
}

function normalizeRenderPriority(value) {
  const clean = String(value || 'normal').toLowerCase();
  return ['high','normal','low'].includes(clean) ? clean : 'normal';
}
function priorityWeight(value) { return ({high:2,normal:1,low:0})[normalizeRenderPriority(value)]; }
function enqueueCreatorRender(jobId, options = {}) {
  if (!safeId(jobId)) return;
  if (!creatorRenderQueue.includes(jobId) && !creatorRenderProcesses.has(jobId)) {
    const priority = normalizeRenderPriority(options.priority || readCreatorRenderStatus(jobId)?.priority);
    const weight = priorityWeight(priority);
    let insertAt = creatorRenderQueue.length;
    for (let i=0;i<creatorRenderQueue.length;i+=1) {
      const existing = readCreatorRenderStatus(creatorRenderQueue[i]);
      if (priorityWeight(existing?.priority) < weight) { insertAt = i; break; }
    }
    creatorRenderQueue.splice(insertAt,0,jobId);
  }
  const current = readCreatorRenderStatus(jobId);
  const priority = normalizeRenderPriority(options.priority || current?.priority);
  writeCreatorRenderStatus(jobId,{status:'queued',stage:'queued',priority,progress:Math.max(1,Number(current?.progress)||1),error:null,finishedAt:null},`Đã xếp job vào hàng đợi render · ưu tiên ${priority}.`);
  persistCreatorQueueState();
  setImmediate(pumpCreatorRenderQueue);
}
function startCreatorQualityGate(jobId, force = false) {
  const status = readCreatorRenderStatus(jobId);
  if (!status || status.status !== 'completed' || status.preview || !fs.existsSync(CREATOR_QUALITY_GATE_WORKER)) return false;
  if (creatorQualityProcesses.has(jobId) && !force) return false;
  if (status.qualityGate?.status === 'completed' && !force) return false;
  writeCreatorRenderStatus(jobId,{qualityGate:{status:'queued',score:null,verdict:null,queuedAt:Date.now()}},'Quality Gate: đã xếp kiểm tra output.');
  const child = spawn(process.execPath,[CREATOR_QUALITY_GATE_WORKER,jobId],{cwd:path.resolve(__dirname,'..','..'),windowsHide:true,stdio:'ignore',env:{...process.env}});
  creatorQualityProcesses.set(jobId,child);
  child.once('error',err=>{
    creatorQualityProcesses.delete(jobId);
    writeCreatorRenderStatus(jobId,{qualityGate:{status:'failed',error:err.message,finishedAt:Date.now()}},`Quality Gate không khởi động được: ${err.message}`,'warn');
  });
  child.once('close',()=>{
    creatorQualityProcesses.delete(jobId);
    const latest=readCreatorRenderStatus(jobId);
    if(latest?.qualityGate?.status==='queued'||latest?.qualityGate?.status==='running') writeCreatorRenderStatus(jobId,{qualityGate:{status:'failed',error:'Quality Gate worker dừng trước khi tạo report.',finishedAt:Date.now()}},'Quality Gate worker dừng trước khi hoàn tất.','warn');
  });
  return true;
}
function finishCreatorRenderProcess(jobId, code, signal) {
  const entry=creatorRenderProcesses.get(jobId);if(entry?.remoteTimer)clearInterval(entry.remoteTimer);
  creatorRenderProcesses.delete(jobId);
  const status = readCreatorRenderStatus(jobId);
  if (status && !['completed','failed','cancelled'].includes(status.status)) {
    writeCreatorRenderStatus(jobId,{status:'failed',stage:'failed',finishedAt:Date.now(),error:`Render worker dừng ngoài dự kiến (${signal || `exit ${code}`}).`},'Render worker dừng ngoài dự kiến.','error');
  } else if (status?.status === 'completed' && !status.preview) {
    setTimeout(()=>startCreatorQualityGate(jobId,false),150);
  }
  setImmediate(pumpCreatorRenderQueue);
}
function attachRemoteCreator(jobId,executionId){
 if(creatorRenderProcesses.has(jobId))return;let busy=false,lastDispatch=0;const item={remote:true,remoteTimer:null};creatorRenderProcesses.set(jobId,item);
 async function monitor(){if(busy||creatorRenderProcesses.get(jobId)!==item)return;const st=readCreatorRenderStatus(jobId);if(!st||['completed','failed','cancelled'].includes(st.status)){finishCreatorRenderProcess(jobId,0,'remote-finished');return}if(Date.now()-lastDispatch<15000)return;busy=true;lastDispatch=Date.now();try{await creatorRemote.request('POST',`/jobs/${jobId}/start`,{executionId})}catch(_){/* Keep the same execution ID. Never silently fall back or create another provider request. */}finally{busy=false}}
 item.remoteTimer=setInterval(monitor,2500);item.remoteTimer.unref?.();monitor();
}
function startCreatorRenderProcess(jobId) {
  if(creatorRemote.config().enabled){const executionId=crypto.randomBytes(12).toString('hex');writeCreatorRenderStatus(jobId,{status:'running',stage:'dispatching',workerMode:'remote',remoteExecutionId:executionId,workerPid:null,progress:2,startedAt:Date.now()},'Đang chuyển bản dựng sang Creator executor.');attachRemoteCreator(jobId,executionId);return;}
  const dir = creatorRenderJobDir(jobId);
  const spec = creatorRenderSpecPath(jobId);
  if (!dir || !fs.existsSync(spec) || !fs.existsSync(CREATOR_RENDER_WORKER)) {
    writeCreatorRenderStatus(jobId,{status:'failed',stage:'failed',finishedAt:Date.now(),error:'Thiếu render worker hoặc spec job.'},'Không thể khởi động render worker.','error');
    return;
  }
  const stdout = fs.createWriteStream(path.join(dir,'worker.stdout.log'),{flags:'a'});
  const stderr = fs.createWriteStream(path.join(dir,'worker.stderr.log'),{flags:'a'});
  const child = spawn(process.execPath,[CREATOR_RENDER_WORKER,jobId],{
    cwd:path.resolve(__dirname,'..','..'),
    windowsHide:true,
    detached:process.platform !== 'win32',
    stdio:['ignore','pipe','pipe'],
    env:{...process.env},
  });
  child.stdout.pipe(stdout); child.stderr.pipe(stderr);
  creatorRenderProcesses.set(jobId,{child,stdout,stderr});
  writeCreatorRenderStatus(jobId,{status:'running',stage:'starting',progress:3,workerPid:child.pid,startedAt:Date.now()},`Render worker PID ${child.pid} đã khởi động.`);
  child.once('error',err=>{
    writeCreatorRenderStatus(jobId,{status:'failed',stage:'failed',finishedAt:Date.now(),error:err.message},`Không khởi động được render worker: ${err.message}`,'error');
    finishCreatorRenderProcess(jobId,1,'spawn-error');
  });
  child.once('close',(code,signal)=>finishCreatorRenderProcess(jobId,code,signal));
}
function pumpCreatorRenderQueue() {
  if (referenceAnalysis.isRunning() || require('../services/threads-projects').isRunning()) return;
  if (creatorRenderQueuePaused) return;
  let changed = false;
  while (creatorActiveWorkerCount() < creatorRenderConcurrency && creatorRenderQueue.length) {
    const jobId = creatorRenderQueue.shift(); changed = true;
    const status = readCreatorRenderStatus(jobId);
    if (!status || status.status !== 'queued') continue;
    startCreatorRenderProcess(jobId);
  }
  if (changed) persistCreatorQueueState();
}
function killCreatorWorkerPid(pid, child = null) {
  const n = Number(pid || 0);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    if (process.platform === 'win32') {
      const r = spawnSync('taskkill',['/PID',String(n),'/T','/F'],{windowsHide:true,encoding:'utf8',timeout:10000});
      return r.status === 0;
    }
    try { process.kill(-n,'SIGTERM'); }
    catch (_) { if (child?.kill) child.kill('SIGTERM'); else process.kill(n,'SIGTERM'); }
    return true;
  } catch (_) { return false; }
}
async function cancelCreatorRenderProcess(jobId) {
  const st=readCreatorRenderStatus(jobId);if(st?.workerMode==='remote'&&st?.remoteExecutionId){await creatorRemote.request('POST',`/jobs/${jobId}/cancel`,{executionId:st.remoteExecutionId});return true;}
  const entry = creatorRenderProcesses.get(jobId);
  if (entry?.child?.pid) return killCreatorWorkerPid(entry.child.pid, entry.child);
  const recoveredPid = creatorRecoveredWorkers.get(jobId) || readCreatorRenderStatus(jobId)?.workerPid;
  if (recoveredPid && creatorPidAlive(recoveredPid)) return killCreatorWorkerPid(recoveredPid);
  return false;
}
function creatorPidAlive(pid) {
  const n=Number(pid||0); if(!Number.isInteger(n)||n<=0)return false;
  try {
    if(process.platform==='win32'){const r=spawnSync('tasklist',['/FI',`PID eq ${n}`,'/NH'],{windowsHide:true,encoding:'utf8',timeout:3000});return r.status===0&&String(r.stdout||'').includes(String(n));}
    process.kill(n,0); return true;
  } catch (_) { return false; }
}
function recoverCreatorRenderJobs() {
  const recoverable = new Set();
  try {
    const dirs = fs.readdirSync(CREATOR_RENDER_JOB_DIR,{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name).filter(safeId);
    for (const jobId of dirs) {
      const status = readCreatorRenderStatus(jobId);
      if (!status || !fs.existsSync(creatorRenderSpecPath(jobId))) continue;
      if (status.status === 'completed' && !status.preview && status.qualityGate?.status !== 'completed') {
        setTimeout(()=>startCreatorQualityGate(jobId,false),200);
        continue;
      }
      if(status.status==='running'&&status.workerMode==='remote'&&status.remoteExecutionId){attachRemoteCreator(jobId,status.remoteExecutionId);continue;}
      if (status.status === 'running' && creatorPidAlive(status.workerPid)) {
        creatorRecoveredWorkers.set(jobId, Number(status.workerPid));
        writeCreatorRenderStatus(jobId,{},'Server khởi động lại: render worker cũ vẫn đang chạy, không tạo job trùng.','warn');
        continue;
      }
      if (status.status === 'running' || status.status === 'queued') {
        writeCreatorRenderStatus(jobId,{status:'queued',stage:'queued',progress:Math.min(5,Number(status.progress)||1),workerPid:null,error:null},'Server khởi động lại: job được đưa về hàng đợi.','warn');
        recoverable.add(jobId);
      }
    }
  } catch (_) {}
  const savedOrder = Array.isArray(initialCreatorQueueState.order) ? initialCreatorQueueState.order.map(safeId).filter(Boolean) : [];
  for (const jobId of savedOrder) {
    if (!recoverable.has(jobId) || creatorRenderQueue.includes(jobId)) continue;
    creatorRenderQueue.push(jobId); recoverable.delete(jobId);
  }
  const rest = [...recoverable].sort((a,b)=>{
    const sa=readCreatorRenderStatus(a)||{}, sb=readCreatorRenderStatus(b)||{};
    const priorityDiff=priorityWeight(sb.priority)-priorityWeight(sa.priority);
    return priorityDiff || Number(sa.createdAt||0)-Number(sb.createdAt||0);
  });
  creatorRenderQueue.push(...rest);
  persistCreatorQueueState();
  pumpCreatorRenderQueue();
}
function reconcileCreatorRecoveredWorkers() {
  let released = false;
  for (const [jobId,pid] of [...creatorRecoveredWorkers.entries()]) {
    const status = readCreatorRenderStatus(jobId);
    if (status && ['completed','failed','cancelled'].includes(status.status)) {
      creatorRecoveredWorkers.delete(jobId); released = true;
      if (status.status === 'completed' && !status.preview) setTimeout(()=>startCreatorQualityGate(jobId,false),150);
      continue;
    }
    if (status?.status !== 'running' || Number(status.workerPid) !== Number(pid) || !creatorPidAlive(pid)) {
      creatorRecoveredWorkers.delete(jobId); released = true;
      if (status?.status === 'running' && fs.existsSync(creatorRenderSpecPath(jobId))) {
        writeCreatorRenderStatus(jobId,{status:'queued',stage:'queued',progress:Math.min(5,Number(status.progress)||1),workerPid:null,error:null},'Render worker phục hồi không còn hoạt động: đưa job lại vào hàng chờ.','warn');
        if (!creatorRenderQueue.includes(jobId)) creatorRenderQueue.push(jobId);
      }
    }
  }
  if (released) { persistCreatorQueueState(); pumpCreatorRenderQueue(); }
}
setImmediate(recoverCreatorRenderJobs);
const creatorRecoveredWatch = setInterval(reconcileCreatorRecoveredWorkers, 2000);
creatorRecoveredWatch.unref?.();

function browserCandidate() {
  const configured = String(process.env.REMOTION_BROWSER_EXECUTABLE || '').trim();
  if (configured && fs.existsSync(configured)) return {ready:true,path:configured,source:'REMOTION_BROWSER_EXECUTABLE'};
  const candidates = [];
  if (process.platform === 'win32') {
    const pf=process.env.PROGRAMFILES, pfx=process.env['PROGRAMFILES(X86)'], local=process.env.LOCALAPPDATA;
    candidates.push(
      pf&&path.join(pf,'Google','Chrome','Application','chrome.exe'),
      pfx&&path.join(pfx,'Google','Chrome','Application','chrome.exe'),
      local&&path.join(local,'Google','Chrome','Application','chrome.exe'),
      pf&&path.join(pf,'Microsoft','Edge','Application','msedge.exe'),
      pfx&&path.join(pfx,'Microsoft','Edge','Application','msedge.exe'),
      local&&path.join(local,'Microsoft','Edge','Application','msedge.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome','/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge','/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else candidates.push('/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/google-chrome','/usr/bin/google-chrome-stable');
  const hit = candidates.filter(Boolean).find(x=>fs.existsSync(x));
  if (hit) return {ready:true,path:hit,source:'system'};
  const cacheRoots = process.platform === 'win32'
    ? [process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'ms-playwright')]
    : [process.env.HOME&&path.join(process.env.HOME,'.cache','ms-playwright')];
  for (const root of cacheRoots.filter(Boolean)) {
    try {
      for (const name of fs.readdirSync(root)) {
        if (!/^chromium-/.test(name)) continue;
        const base = path.join(root,name);
        const options = process.platform === 'win32' ? [path.join(base,'chrome-win','chrome.exe'),path.join(base,'chrome-win64','chrome.exe')] : [path.join(base,'chrome-linux','chrome'),path.join(base,'chrome-linux64','chrome')];
        const cached = options.find(x=>fs.existsSync(x));
        if (cached) return {ready:true,path:cached,source:'playwright-cache'};
      }
    } catch (_) {}
  }
  return {ready:false,path:'',source:'none'};
}
async function networkReady() {
  try {
    await Promise.race([
      dns.lookup('api.openai.com'),
      new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),1500)),
    ]);
    return true;
  } catch (_) { return false; }
}
function diskFreeBytes() {
  try {
    if (typeof fs.statfsSync !== 'function') return null;
    const st = fs.statfsSync(DATA_ROOT);
    return Number(st.bavail) * Number(st.bsize);
  } catch (_) { return null; }
}
router.get('/preflight', async (req,res) => {
  const templateId = String(req.query.templateId || '').trim();
  const needsTemplate = Boolean(templateId);
  const ff = spawnSync(FFMPEG,['-version'],{windowsHide:true,encoding:'utf8',timeout:5000});
  const ffprobeBin = String(process.env.FFPROBE_PATH || 'ffprobe').trim();
  const probe = spawnSync(ffprobeBin,['-version'],{windowsHide:true,encoding:'utf8',timeout:5000});
  const nodeMajor = Number(process.versions.node.split('.')[0] || 0);
  const remotionDeps = fs.existsSync(path.join(TEMPLATE_ENGINE_DIR,'node_modules','@remotion','renderer','package.json')) && fs.existsSync(path.join(TEMPLATE_ENGINE_DIR,'node_modules','@remotion','bundler','package.json'));
  const browser = browserCandidate();
  const freeBytes = diskFreeBytes();
  const net = await networkReady();
  const checks = [
    {id:'node',label:'Node.js',required:true,ok:nodeMajor>=18&&nodeMajor<25,detail:process.version,fix:'Cài Node.js 18–24 rồi chạy lại CAI-DAT-WINDOWS.bat.'},
    {id:'ffmpeg',label:'FFmpeg',required:true,ok:ff.status===0,detail:ff.status===0?'Sẵn sàng':'Không tìm thấy',fix:'Cài FFmpeg hoặc đặt FFMPEG_PATH.'},
    {id:'ffprobe',label:'FFprobe',required:true,ok:probe.status===0,detail:probe.status===0?'Sẵn sàng':'Không tìm thấy',fix:'FFprobe thường đi cùng FFmpeg; kiểm tra PATH.'},
    {id:'disk',label:'Dung lượng trống',required:true,ok:freeBytes==null||freeBytes>=2*1024*1024*1024,detail:freeBytes==null?'Không đọc được':`${(freeBytes/1024/1024/1024).toFixed(1)} GB trống`,fix:'Giải phóng ít nhất 2 GB trước khi render.'},
    {id:'render-worker',label:'Creator render worker',required:true,ok:fs.existsSync(CREATOR_RENDER_WORKER),detail:fs.existsSync(CREATOR_RENDER_WORKER)?'Worker Creator Production Suite sẵn sàng':'Thiếu server/workers/video60-render-job.js',fix:'Giải nén lại đúng bản QTB.AI Creator v4.50.'},
    {id:'template-contract',label:'Template contract',required:needsTemplate,ok:!needsTemplate||(TEMPLATE_IDS.has(templateId)&&Boolean(getTemplateContract(templateId))),detail:needsTemplate?(TEMPLATE_IDS.has(templateId)&&getTemplateContract(templateId)?`Template ${templateId} hợp lệ`:'Template tham khảo/chưa có contract render'):'Free-style',fix:'Chọn template có nhãn TẠO ĐƯỢC trong Creator.'},
    {id:'remotion',label:'Remotion template engine',required:needsTemplate,ok:!needsTemplate||remotionDeps,detail:needsTemplate?(remotionDeps?'@remotion/renderer đã cài':'Thiếu node_modules của template-engine'):'Không cần cho free-style',fix:'Chạy CAI-DAT-WINDOWS.bat để cài template-engine dependencies.'},
    {id:'browser',label:'Chrome / Edge / Chromium',required:needsTemplate,ok:!needsTemplate||browser.ready,detail:needsTemplate?(browser.ready?`${browser.source}: ${browser.path}`:'Chưa tìm thấy browser render'):'Không cần cho free-style',fix:'Cài Chrome/Edge hoặc chạy setup để có Playwright Chromium.'},
    {id:'network',label:'Internet',required:false,ok:net,detail:net?'DNS tới API hoạt động':'Không resolve được api.openai.com',fix:'Cần internet khi tạo storyboard/TTS/STT; render storyboard có sẵn vẫn có thể chạy offline.'},
    {id:'openai',label:'OpenAI storyboard',required:false,ok:openai.isConfigured(),detail:openai.isConfigured()?'OPENAI_API_KEY đã cấu hình':'Chưa cấu hình',fix:'Cần khi dùng AI phân tích video và tạo storyboard.'},
    {id:'tts',label:'TTS (Gemini / ElevenLabs)',required:false,ok:Boolean(String(process.env.GEMINI_API_KEY||process.env.ELEVENLABS_API_KEY||'').trim()),detail:String(process.env.ELEVENLABS_API_KEY||'').trim()?'ElevenLabs':String(process.env.GEMINI_API_KEY||'').trim()?'Gemini':'Chưa cấu hình',fix:'Pipeline text-to-video đầy đủ cần ít nhất Gemini hoặc ElevenLabs.'},
    {id:'stt',label:'STT (Groq / stt.ai)',required:false,ok:Boolean(String(process.env.GROQ_API_KEY||process.env.STT_API_KEY||'').trim()),detail:String(process.env.GROQ_API_KEY||'').trim()?'Groq':String(process.env.STT_API_KEY||'').trim()?'stt.ai':'Chưa cấu hình',fix:'Pipeline text-to-video đầy đủ cần ít nhất Groq hoặc stt.ai.'},
  ];
  const required = checks.filter(x=>x.required);
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,ready:required.every(x=>x.ok),templateId:templateId||null,checks,queue:creatorQueueSummary(),platform:{os:`${os.platform()} ${os.release()}`,arch:os.arch(),node:process.version}});
});

router.post('/render-job', upload.array('media',20), async (req,res) => {
  const mediaFiles = req.files || [];
  let jobDir = '',generatedVoicePath = '',ttsBilling=null,renderBilling=null,ttsGenerated=false,renderQueued=false;
  try {
    const ownerId = renderUserId(req);
    const clientRequestId = normalizeCreatorClientRequestId(req.get('x-idempotency-key') || req.body.clientRequestId);
    if (clientRequestId) {
      const existing = findCreatorRenderByClientRequest(ownerId, clientRequestId);
      if (existing) {
        cleanupTmp(mediaFiles);
        return res.status(200).json({success:true,reused:true,duplicate:true,job:publicCreatorRenderStatus(existing)});
      }
    }
    if (creatorRenderQueue.length >= CREATOR_RENDER_QUEUE_MAX) throw new Error(`Hàng chờ đã đạt giới hạn ${CREATOR_RENDER_QUEUE_MAX} job. Hãy chờ hoặc dọn queue trước.`);
    const source = readUpload(req.body.sourceId);
    const plan = parseJson(req.body.plan,null);
    const style = parseJson(req.body.style,{});
    const creatorSuite = parseJson(req.body.creatorSuite,{});
    const templateId = templateIdFrom(req.body.templateId || plan?.templateId);
    const ratio = templateId ? '9:16' : (['9:16','16:9','1:1','4:5'].includes(req.body.ratio) ? req.body.ratio : '9:16');
    const templateContract = templateId ? getTemplateContract(templateId) : null;
    const requestedContractVersion = Number(req.body.templateContractVersion || plan?.templateContract?.version || 0);
    if (templateContract && requestedContractVersion && requestedContractVersion !== Number(templateContract.version)) throw new Error('Template đã được cập nhật. Hãy chọn lại mẫu trước khi xuất video.');
    if (!source) throw new Error('Video nguồn đã hết phiên. Hãy tạo storyboard lại.');
    if(source.ownerId&&String(source.ownerId)!==String(ownerId))throw Error('Video nguồn không thuộc tài khoản đang dựng. Mở lại dự án để khôi phục nguồn có quyền.');
    if (!plan || !Array.isArray(plan.scenes) || !plan.scenes.length) throw new Error('Chưa có storyboard để render.');
    const previewSceneIndex = req.body.previewSceneIndex === undefined ? null : Number(req.body.previewSceneIndex);
    if(previewSceneIndex!==null){sceneQuality.windowFor(plan,previewSceneIndex);if(Number(req.body.previewSeconds)>0)throw new Error('Chọn xem thử một cảnh hoặc đoạn đầu, không dùng cả hai.');}
    const projectId = /^[a-zA-Z0-9_-]{6,100}$/.test(String(req.body.projectId||'')) ? String(req.body.projectId) : null;
    if (projectId && !hasProjectAccess(req,projectId,'editor')) throw new Error('Bạn không có quyền render project này.');
    const workspaceId = projectId ? workspaceIdForProject(projectId) : null;
    if(creatorRemote.config().enabled)await creatorRemote.preflight();
    const jobId = id();
    jobDir = creatorRenderJobDir(jobId);
    const assetsDir = path.join(jobDir,'assets');
    fs.mkdirSync(assetsDir,{recursive:true});
    const assets = mediaFiles.map((file,index)=>{
      const ext = extFrom(file);
      const target = path.join(assetsDir,`${String(index+1).padStart(2,'0')}-${crypto.randomBytes(4).toString('hex')}${ext}`);
      fs.renameSync(file.path,target);
      file.path='';
      const probe = creatorAssets.probeMedia(target);
      return {path:target,mime:file.mimetype,name:file.originalname,size:file.size||0,width:probe.width||null,height:probe.height||null,duration:probe.duration||null,uploadIndex:index,persistent:false};
    });
    const persistentIds = [...new Set((plan.scenes || []).map(scene => creatorAssets.safeAssetId(scene?.assetId)).filter(Boolean))];
    if (projectId) {
      for (const assetId of persistentIds) {
        const resolved = creatorAssets.resolve(projectId, assetId);
        if (resolved) assets.push(resolved);
      }
    }
    // V4 pre-render Output Quality Tuner: repair weak auto B-roll, crop risk,
    // long static scenes and subtitle safe-zone before the expensive final render.
    const sourceInfo=creatorSourceInfo(source.path);const checked=creatorCheck.inspect({plan,sourceReady:sourceInfo.ready,sourceDuration:sourceInfo.duration,assets,suite:creatorSuite});if(!checked.ready)throw Error(checked.issues.filter(i=>i.level==='error').map(i=>i.message).join(' '));
    if(creatorSuite.subtitles?.sync==='manual')subtitleCues.normalize(creatorSuite.subtitles.cues,checked.duration);
    let music=null;if(creatorSuite.music?.assetId){const track=projectId?projectMedia.read(projectId,creatorSuite.music.assetId):null;if(!track||!track.mime.startsWith('audio/'))throw Error('Nhạc không thuộc dự án hoặc đã mất.');music={path:track.path,volume:Math.max(0,Math.min(1,Number(creatorSuite.music.volume)||0)),name:track.name};}
    const tuning = outputQualityTuner.tune({
      plan, assets, ratio, creatorSuite, templateId,
      pace:String(plan?.templateLock?.outputRhythm?.pace || creatorSuite?.pace || 'medium')
    });
    plan.scenes = tuning.plan.scenes;
    plan.outputQualityTuner = tuning.report;
    if (tuning.creatorSuite?.subtitles) creatorSuite.subtitles = tuning.creatorSuite.subtitles;
    if (tuning.creatorSuite?.voice) creatorSuite.voice = tuning.creatorSuite.voice;
    let voiceover = null;
    const voiceSettings = creatorSuite?.voice && typeof creatorSuite.voice === 'object' ? creatorSuite.voice : {};
    if (['tts','mix'].includes(String(voiceSettings.mode || 'source'))) {
      const script = String(voiceSettings.script || (plan.scenes || []).map(scene => scene.voiceText || scene.narration || scene.caption || '').join(' ')).replace(/\s+/g,' ').trim().slice(0,5000);
      if (!script) throw new Error('Voice Studio đang ở chế độ TTS nhưng chưa có lời thoại.');
      const voiceId=String(voiceSettings.voiceId||'vi-narrator'),ttsCoins=ttsService.calcCost(script.length,voiceId);ttsBilling=requestBilling.reserve({userId:ownerId},{amount:ttsCoins,feature:'creator_tts',title:'Creator · Giọng đọc TTS',note:`${script.length} ký tự · ${voiceId}`});if(!ttsBilling.ok)throw Object.assign(Error(ttsBilling.error),{status:ttsBilling.status});
      const ttsResult = await ttsService.synthesizeSpeech({text:script, voice:voiceId, speed:clamp(voiceSettings.speed,0.7,1.4,1), format:'mp3'});
      if (!ttsResult.ok || !ttsResult.filePath || !fs.existsSync(ttsResult.filePath)) throw new Error(ttsResult.error || 'Không tạo được voiceover TTS.');ttsGenerated=true;
      generatedVoicePath = ttsResult.filePath;
      const voicePath = path.join(jobDir,'voiceover.mp3');
      fs.copyFileSync(ttsResult.filePath, voicePath);
      try { fs.rmSync(ttsResult.filePath,{force:true}); } catch (_) {}
      generatedVoicePath = '';
      voiceover = {path:voicePath,provider:ttsResult.provider||'OpenAI',voiceId:String(voiceSettings.voiceId || 'vi-narrator'),speed:clamp(voiceSettings.speed,0.7,1.4,1)};
    }
    const previewSeconds = clamp(req.body.previewSeconds,0,15,0);
    const priority = normalizeRenderPriority(req.body.priority);
    const label = String(req.body.label || '').replace(/[\r\n\t]/g,' ').trim().slice(0,120);
    const batchGroup = /^[a-zA-Z0-9_-]{6,100}$/.test(String(req.body.batchGroup||'')) ? String(req.body.batchGroup) : null;
    const exportPreset = String(req.body.exportPreset || '').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,40) || null;
    const templateData = templateId ? normalizeTemplateData(templateId,parseJson(req.body.templateData,plan?.templateData||{})) : {};
    const spec = {id:jobId,ownerId,clientRequestId:clientRequestId||null,createdAt:Date.now(),projectId,workspaceId,label,batchGroup,exportPreset,priority,source:{id:source.id,path:source.path,originalName:source.originalName,mime:source.mime},plan,style,creatorSuite,music,voiceover,templateId,templateContractVersion:templateContract?.version||null,templateData,ratio,previewSeconds,previewSceneIndex,assets};
    const serialized = JSON.stringify(spec);
    if (Buffer.byteLength(serialized,'utf8') > 8*1024*1024) throw new Error('Render spec quá lớn. Hãy giảm số scene hoặc media.');
    fs.writeFileSync(creatorRenderSpecPath(jobId),JSON.stringify(spec,null,2),'utf8');
    const renderQuote=require('../services/service-pricing').localRenderQuote(previewSeconds>0?previewSeconds:previewSceneIndex!==null?20:checked.duration);renderBilling=requestBilling.reserve({userId:ownerId},{amount:renderQuote.coins,feature:'creator_render',title:'Creator · Xuất video',note:`${renderQuote.minutes} phút tính phí render · ${templateId||'tự do'}`,sourceId:`creator_render_${jobId}`});if(!renderBilling.ok)throw Object.assign(Error(renderBilling.error),{status:renderBilling.status});
    writeCreatorRenderStatus(jobId,{id:jobId,ownerId,clientRequestId:clientRequestId||null,projectId,workspaceId,label,batchGroup,exportPreset,priority,coinCost:renderBilling.coins+(ttsGenerated?ttsBilling.coins:0),status:'queued',stage:'queued',progress:1,createdAt:Date.now(),updatedAt:Date.now(),startedAt:null,finishedAt:null,templateId:templateId||null,preview:previewSeconds>0||previewSceneIndex!==null,ratio,scenes:plan.scenes.length,sourceName:source.originalName||'video',voiceMode:voiceover?'tts':'source',persistentAssets:persistentIds.length,outputTuning:{version:tuning.report.version,changeCount:tuning.report.changeCount},logs:[]},`Job render đã được tạo · Output Tuner V4 áp dụng ${tuning.report.changeCount} chỉnh sửa an toàn.`);
    enqueueCreatorRender(jobId,{priority});renderQueued=true;
    const status = publicCreatorRenderStatus(readCreatorRenderStatus(jobId));
    return res.status(202).json({success:true,job:status,coinCost:renderBilling.coins+(ttsGenerated?ttsBilling.coins:0),newBalance:renderBilling.newBalance});
  } catch (e) {
    if(ttsBilling&&!ttsGenerated)requestBilling.refund(ttsBilling,e.message);if(renderBilling&&!renderQueued)requestBilling.refund(renderBilling,e.message);
    cleanupTmp(mediaFiles);
    if (generatedVoicePath) { try { fs.rmSync(generatedVoicePath,{force:true}); } catch (_) {} }
    if (jobDir) { try { fs.rmSync(jobDir,{recursive:true,force:true}); } catch (_) {} }
    return res.status(e.status||400).json({success:false,error:e.message||'Không tạo được render job.'});
  }
});
router.get('/render-job/by-request/:clientRequestId', (req,res) => {
  const ownerId = renderUserId(req); if (!ownerId) return res.status(401).json({success:false,error:'Bạn cần đăng nhập.'});
  const clientRequestId = normalizeCreatorClientRequestId(req.params.clientRequestId);
  if (!clientRequestId) return res.status(400).json({success:false,error:'Request ID không hợp lệ.'});
  const found = findCreatorRenderByClientRequest(ownerId, clientRequestId);
  if (!found) return res.status(404).json({success:false,error:'Chưa tìm thấy render job cho request này.'});
  res.setHeader('Cache-Control','no-store');
  return res.json({success:true,job:publicCreatorRenderStatus(found)});
});

router.get('/render-job/:jobId' , (req,res) => {
  const status = readCreatorRenderStatus(req.params.jobId);
  if (!status) return res.status(404).json({success:false,error:'Không tìm thấy render job.'});
  if (!canAccessRender(req,status)) return res.status(403).json({success:false,error:'Không có quyền xem render job này.'});
  res.setHeader('Cache-Control','no-store');
  return res.json({success:true,job:publicCreatorRenderStatus(status)});
});

router.get('/render-job/:jobId/quality-gate', (req,res) => {
  const jobId=safeId(req.params.jobId); const status=jobId?readCreatorRenderStatus(jobId):null;
  if(!status) return res.status(404).json({success:false,error:'Không tìm thấy render job.'});
  const report=creatorQuality.readReport(jobId);
  res.setHeader('Cache-Control','no-store');
  return res.json({success:true,jobId,qualityGate:status.qualityGate||{status:report?'completed':'idle'},report});
});
router.post('/render-job/:jobId/quality-gate', (req,res) => {
  const jobId=safeId(req.params.jobId); const status=jobId?readCreatorRenderStatus(jobId):null;
  if(!status) return res.status(404).json({success:false,error:'Không tìm thấy render job.'});
  if(status.status!=='completed') return res.status(409).json({success:false,error:'Quality Gate chỉ chạy sau khi render hoàn tất.'});
  if(status.preview) return res.status(409).json({success:false,error:'Quality Gate final không chạy cho preview.'});
  const running=creatorQualityProcesses.has(jobId);
  if(!running) startCreatorQualityGate(jobId,true);
  return res.status(202).json({success:true,jobId,qualityGate:readCreatorRenderStatus(jobId)?.qualityGate||{status:'queued'}});
});
router.post('/render-job/:jobId/quality-repair', (req,res) => {
  const sourceId=safeId(req.params.jobId); const sourceStatus=sourceId?readCreatorRenderStatus(sourceId):null;
  const report=sourceId?creatorQuality.readReport(sourceId):null;
  let sourceSpec=null;try{sourceSpec=sourceId?JSON.parse(fs.readFileSync(creatorRenderSpecPath(sourceId),'utf8')):null}catch(_){}
  if(!sourceStatus||!sourceSpec||!report) return res.status(404).json({success:false,error:'Thiếu job/spec/Quality Gate report để rerender.'});
  const requested=Array.isArray(req.body?.sceneIndexes)?req.body.sceneIndexes:report.repairableSceneIndexes;
  const sceneIndexes=[...new Set((requested||[]).map(Number).filter(i=>Number.isInteger(i)&&i>=0&&i<(sourceSpec.plan?.scenes?.length||0)))].slice(0,18);
  if(!sceneIndexes.length) return res.status(409).json({success:false,error:'Quality Gate không có scene nào phù hợp để cache-bypass rerender.'});
  try{
    const jobId=id(); const jobDir=creatorRenderJobDir(jobId); fs.mkdirSync(jobDir,{recursive:true});
    const assetsDir=path.join(jobDir,'assets');fs.mkdirSync(assetsDir,{recursive:true});
    const assets=(sourceSpec.assets||[]).map((asset,index)=>{if(!asset?.path||!fs.existsSync(asset.path))return null;const ext=path.extname(asset.path)||'.bin';const target=path.join(assetsDir,`${String(index+1).padStart(2,'0')}-${crypto.randomBytes(4).toString('hex')}${ext}`);fs.copyFileSync(asset.path,target);return {...asset,path:target};}).filter(Boolean);
    const priority=normalizeRenderPriority(req.body?.priority||'high');
    const label=String(req.body?.label||`QA repair · ${sourceStatus.label||sourceStatus.sourceName||sourceId}`).trim().slice(0,120);
    const spec={...sourceSpec,id:jobId,createdAt:Date.now(),assets,priority,label,batchGroup:null,qualityRepairOf:sourceId,forceRerenderScenes:sceneIndexes};
    fs.writeFileSync(creatorRenderSpecPath(jobId),JSON.stringify(spec,null,2),'utf8');
    writeCreatorRenderStatus(jobId,{id:jobId,ownerId:spec.ownerId||renderUserId(req),projectId:spec.projectId||null,workspaceId:spec.workspaceId||null,label,priority,status:'queued',stage:'queued',progress:1,createdAt:Date.now(),updatedAt:Date.now(),templateId:spec.templateId||null,preview:false,ratio:spec.ratio||'9:16',scenes:spec.plan?.scenes?.length||0,sourceName:spec.source?.originalName||'video',qualityRepairOf:sourceId,forceRerenderScenes:sceneIndexes,logs:[]},`Quality Gate repair: bỏ cache scene ${sceneIndexes.map(i=>i+1).join(', ')}.`);
    enqueueCreatorRender(jobId,{priority});
    return res.status(202).json({success:true,job:publicCreatorRenderStatus(readCreatorRenderStatus(jobId)),sceneIndexes});
  }catch(e){return res.status(400).json({success:false,error:e.message||'Không tạo được Quality Repair job.'});}
});
router.post('/render-job/:jobId/cancel', async (req,res) => {
  const jobId = safeId(req.params.jobId);
  const status = jobId ? readCreatorRenderStatus(jobId) : null;
  if (!status) return res.status(404).json({success:false,error:'Không tìm thấy render job.'});
  if (!canAccessRender(req,status)) return res.status(403).json({success:false,error:'Không có quyền hủy render job này.'});
  if (['completed','failed','cancelled'].includes(status.status)) return res.json({success:true,job:publicCreatorRenderStatus(status)});
  const q = creatorRenderQueue.indexOf(jobId); if (q >= 0) { creatorRenderQueue.splice(q,1); persistCreatorQueueState(); }
  try{await cancelCreatorRenderProcess(jobId)}catch(e){return res.status(503).json({success:false,error:'Chưa xác nhận được worker đã dừng. Kiểm tra kết nối worker rồi hủy lại.'})}
  creatorRecoveredWorkers.delete(jobId);
  const next = writeCreatorRenderStatus(jobId,{status:'cancelled',stage:'cancelled',finishedAt:Date.now(),workerPid:null,error:null},'Người dùng đã hủy render.','warn');
  return res.json({success:true,job:publicCreatorRenderStatus(next)});
});
router.post('/render-job/:jobId/retry', (req,res) => {
  const jobId = safeId(req.params.jobId);
  const status = jobId ? readCreatorRenderStatus(jobId) : null;
  if (!status || !fs.existsSync(creatorRenderSpecPath(jobId))) return res.status(404).json({success:false,error:'Không tìm thấy render job/spec để thử lại.'});
  if (!canAccessRender(req,status)) return res.status(403).json({success:false,error:'Không có quyền thử lại render job này.'});
  if (!['failed','cancelled'].includes(status.status)) return res.status(409).json({success:false,error:'Chỉ retry job đã lỗi hoặc đã hủy.'});
  const attempts = Number(status.attempts||0)+1;
  writeCreatorRenderStatus(jobId,{status:'queued',stage:'queued',progress:1,error:null,finishedAt:null,startedAt:null,workerPid:null,attempts},`Retry lần ${attempts}.`,'warn');
  enqueueCreatorRender(jobId);
  return res.status(202).json({success:true,job:publicCreatorRenderStatus(readCreatorRenderStatus(jobId))});
});
router.get('/render-jobs', (req,res) => {
  const limit = Math.max(1,Math.min(50,Number(req.query.limit||20)||20));
  const projectId = /^[a-zA-Z0-9_-]{6,100}$/.test(String(req.query.projectId||'')) ? String(req.query.projectId) : '';
  const uid = renderUserId(req);
  if (!uid) return res.status(401).json({success:false,error:'Bạn cần đăng nhập.'});
  const rows = [];
  try {
    for (const ent of fs.readdirSync(CREATOR_RENDER_JOB_DIR,{withFileTypes:true})) {
      if (!ent.isDirectory() || !safeId(ent.name)) continue;
      const st = readCreatorRenderStatus(ent.name);
      if (!st || (projectId && st.projectId !== projectId)) continue;
      if (st.ownerId && String(st.ownerId)!==String(uid)) continue;
      if (!st.ownerId && process.env.NODE_ENV==='production') continue;
      rows.push(publicCreatorRenderStatus(st));
    }
  } catch (_) {}
  rows.sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0));
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,jobs:rows.slice(0,limit),queue:creatorQueueSummary()});
});


// ---- Creator Complete v4.00: render queue controls / batch-safe job operations ----
router.get('/render-queue', (req,res) => {
  const jobs = creatorRenderQueue.map(id => publicCreatorRenderStatus(readCreatorRenderStatus(id))).filter(Boolean);
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,queue:creatorQueueSummary(),jobs});
});
router.post('/render-queue/pause', (req,res) => {
  creatorRenderQueuePaused = true;
  persistCreatorQueueState();
  res.json({success:true,queue:creatorQueueSummary()});
});
router.post('/render-queue/resume', (req,res) => {
  creatorRenderQueuePaused = false;
  persistCreatorQueueState();
  setImmediate(pumpCreatorRenderQueue);
  res.json({success:true,queue:creatorQueueSummary()});
});
router.post('/render-queue/concurrency', (req,res) => {
  const requested = Math.round(Number(req.body?.concurrency || 1));
  if (!Number.isFinite(requested) || requested < 1 || requested > CREATOR_RENDER_CONCURRENCY_MAX) {
    return res.status(400).json({success:false,error:`Concurrency phải từ 1 đến ${CREATOR_RENDER_CONCURRENCY_MAX}.`});
  }
  creatorRenderConcurrency = requested;
  persistCreatorQueueState();
  setImmediate(pumpCreatorRenderQueue);
  return res.json({success:true,queue:creatorQueueSummary()});
});
router.post('/render-job/:jobId/move', (req,res) => {
  const jobId = safeId(req.params.jobId);
  const status = jobId ? readCreatorRenderStatus(jobId) : null;
  if (!status) return res.status(404).json({success:false,error:'Không tìm thấy render job.'});
  if (status.status !== 'queued') return res.status(409).json({success:false,error:'Chỉ đổi vị trí job đang chờ.'});
  const idx = creatorRenderQueue.indexOf(jobId);
  if (idx < 0) return res.status(409).json({success:false,error:'Job không còn trong hàng chờ.'});
  const direction = String(req.body?.direction || '').toLowerCase();
  let target = idx;
  if (direction === 'up') target = Math.max(0,idx-1);
  else if (direction === 'down') target = Math.min(creatorRenderQueue.length-1,idx+1);
  else if (direction === 'top') target = 0;
  else if (direction === 'bottom') target = creatorRenderQueue.length-1;
  else return res.status(400).json({success:false,error:'direction phải là up/down/top/bottom.'});
  creatorRenderQueue.splice(idx,1); creatorRenderQueue.splice(target,0,jobId);
  persistCreatorQueueState();
  writeCreatorRenderStatus(jobId,{},`Đã đổi vị trí hàng đợi: ${direction}.`);
  return res.json({success:true,job:publicCreatorRenderStatus(readCreatorRenderStatus(jobId)),queue:creatorQueueSummary()});
});
router.post('/render-job/:jobId/priority', (req,res) => {
  const jobId = safeId(req.params.jobId);
  const status = jobId ? readCreatorRenderStatus(jobId) : null;
  if (!status) return res.status(404).json({success:false,error:'Không tìm thấy render job.'});
  const priority = normalizeRenderPriority(req.body?.priority);
  if (status.status === 'queued') {
    const idx = creatorRenderQueue.indexOf(jobId); if (idx >= 0) creatorRenderQueue.splice(idx,1);
    writeCreatorRenderStatus(jobId,{priority},`Đổi ưu tiên thành ${priority}.`);
    enqueueCreatorRender(jobId,{priority});
  } else writeCreatorRenderStatus(jobId,{priority},`Ghi nhận ưu tiên ${priority} (áp dụng nếu retry).`);
  return res.json({success:true,job:publicCreatorRenderStatus(readCreatorRenderStatus(jobId)),queue:creatorQueueSummary()});
});
router.post('/render-job/:jobId/duplicate', (req,res) => {
  const sourceId = safeId(req.params.jobId);
  const sourceSpec = sourceId ? (()=>{try{return JSON.parse(fs.readFileSync(creatorRenderSpecPath(sourceId),'utf8'));}catch(_){return null}})() : null;
  if (!sourceSpec) return res.status(404).json({success:false,error:'Không tìm thấy spec để nhân bản.'});
  try {
    const jobId = id();
    const jobDir = creatorRenderJobDir(jobId); fs.mkdirSync(jobDir,{recursive:true});
    const assetsDir = path.join(jobDir,'assets'); fs.mkdirSync(assetsDir,{recursive:true});
    const assets = (sourceSpec.assets||[]).map((asset,index)=>{
      if (!asset?.path || !fs.existsSync(asset.path)) return null;
      const ext = path.extname(asset.path) || '.bin';
      const target = path.join(assetsDir,`${String(index+1).padStart(2,'0')}-${crypto.randomBytes(4).toString('hex')}${ext}`);
      fs.copyFileSync(asset.path,target);
      return {...asset,path:target};
    }).filter(Boolean);
    const priority = normalizeRenderPriority(req.body?.priority || sourceSpec.priority);
    const label = String(req.body?.label || sourceSpec.label || '').trim().slice(0,120);
    const spec = {...sourceSpec,id:jobId,createdAt:Date.now(),assets,priority,label,batchGroup:null};
    fs.writeFileSync(creatorRenderSpecPath(jobId),JSON.stringify(spec,null,2),'utf8');
    writeCreatorRenderStatus(jobId,{id:jobId,projectId:spec.projectId||null,label,priority,status:'queued',stage:'queued',progress:1,createdAt:Date.now(),updatedAt:Date.now(),templateId:spec.templateId||null,preview:Number(spec.previewSeconds||0)>0,ratio:spec.ratio||'9:16',scenes:spec.plan?.scenes?.length||0,sourceName:spec.source?.originalName||'video',logs:[]},`Nhân bản từ job ${sourceId}.`);
    enqueueCreatorRender(jobId,{priority});
    return res.status(202).json({success:true,job:publicCreatorRenderStatus(readCreatorRenderStatus(jobId))});
  } catch (e) { return res.status(400).json({success:false,error:e.message||'Không nhân bản được job.'}); }
});
router.delete('/render-job/:jobId', (req,res) => {
  const jobId = safeId(req.params.jobId);
  const status = jobId ? readCreatorRenderStatus(jobId) : null;
  if (!status) return res.status(404).json({success:false,error:'Không tìm thấy render job.'});
  if (['queued','running'].includes(status.status)) return res.status(409).json({success:false,error:'Hãy hủy job trước khi xóa.'});
  try {
    const outputDir = path.join(OUTPUTS_DIR,`video60_job_${jobId}`);
    fs.rmSync(outputDir,{recursive:true,force:true});
    fs.rmSync(creatorRenderJobDir(jobId),{recursive:true,force:true});
    return res.json({success:true,id:jobId});
  } catch (e) { return res.status(500).json({success:false,error:e.message||'Không xóa được job.'}); }
});
router.post('/render-jobs/cleanup', (req,res) => {
  const projectId = /^[a-zA-Z0-9_-]{6,100}$/.test(String(req.body?.projectId||'')) ? String(req.body.projectId) : '';
  const statuses = new Set(Array.isArray(req.body?.statuses) ? req.body.statuses.filter(x=>['completed','failed','cancelled'].includes(x)) : ['completed','failed','cancelled']);
  const olderThanHours = Math.max(0,Math.min(24*365,Number(req.body?.olderThanHours||0)||0));
  const cutoff = olderThanHours ? Date.now()-olderThanHours*3600000 : Infinity;
  let removed = 0;
  try {
    for (const ent of fs.readdirSync(CREATOR_RENDER_JOB_DIR,{withFileTypes:true})) {
      if (!ent.isDirectory() || !safeId(ent.name)) continue;
      const st = readCreatorRenderStatus(ent.name);
      if (!st || (projectId && st.projectId!==projectId) || !statuses.has(st.status)) continue;
      if (olderThanHours && Number(st.finishedAt||st.updatedAt||st.createdAt||Date.now()) > cutoff) continue;
      fs.rmSync(path.join(OUTPUTS_DIR,`video60_job_${ent.name}`),{recursive:true,force:true});
      fs.rmSync(creatorRenderJobDir(ent.name),{recursive:true,force:true});
      removed += 1;
    }
    return res.json({success:true,removed});
  } catch (e) { return res.status(500).json({success:false,error:e.message||'Không dọn được render jobs.'}); }
});


// ---- Creator v4.20–v4.50: persistent Asset Engine + Voice Studio + Production Health ----
router.use('/creator-assets',(req,res,next)=>{
 if(!requireCreatorUser(req,res))return;
 if(req.path==='/search')return next();
 const projectId=creatorAssets.safeProjectId(req.query.projectId||req.body?.projectId);
 // Multipart project ID is parsed by its upload handler; check it there before ingest.
 if(req.method==='POST'&&req.path==='/'&&req.is('multipart/form-data'))return next();
 if(!projectId||!hasProjectAccess(req,projectId,req.method==='GET'?'viewer':'editor'))return res.status(403).json({success:false,error:'Bạn không có quyền truy cập thư viện dự án.'});next();
});
router.get('/creator-assets', (req,res) => {
  if (!requireCreatorUser(req,res)) return;
  const projectId = creatorAssets.safeProjectId(req.query.projectId);
  if (!projectId) return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
  const assets = creatorAssets.list(projectId);
  const stats = creatorAssets.stats(projectId);
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,assets,stats,limits:{maxCount:CREATOR_ASSET_MAX_COUNT,maxBytes:CREATOR_ASSET_MAX_BYTES}});
});
router.post('/creator-assets', (req,res,next) => { if (requireCreatorUser(req,res)) next(); }, upload.array('assets',20), (req,res) => {
  const files = req.files || [];
  const projectId = creatorAssets.safeProjectId(req.body?.projectId);
  if (!projectId) { cleanupTmp(files); return res.status(400).json({success:false,error:'Project ID không hợp lệ.'}); }
  try {
    if(!hasProjectAccess(req,projectId,'editor')){cleanupTmp(files);return res.status(403).json({success:false,error:'Bạn không có quyền sửa thư viện dự án.'})}
    const current = creatorAssets.stats(projectId);
    const incomingBytes = files.reduce((n,file)=>n+Number(file?.size||0),0);
    if (current.count + files.length > CREATOR_ASSET_MAX_COUNT) throw new Error(`Asset Library tối đa ${CREATOR_ASSET_MAX_COUNT} file/project.`);
    if (current.bytes + incomingBytes > CREATOR_ASSET_MAX_BYTES) throw new Error(`Asset Library vượt giới hạn ${(CREATOR_ASSET_MAX_BYTES/1024/1024/1024).toFixed(1)} GB/project.`);
    const rows = files.map(file => creatorAssets.ingest(projectId,file));
    return res.status(201).json({success:true,assets:rows.map(x=>x.record),duplicates:rows.filter(x=>x.duplicate).length,stats:creatorAssets.stats(projectId)});
  } catch (e) {
    cleanupTmp(files);
    return res.status(400).json({success:false,error:e.message||'Không lưu được asset.'});
  }
});
router.get('/creator-assets/:assetId/file', (req,res) => {
  if (!requireCreatorUser(req,res)) return;
  const projectId = creatorAssets.safeProjectId(req.query.projectId);
  const meta = creatorAssets.readMeta(projectId,req.params.assetId);
  if (!meta) return res.status(404).json({success:false,error:'Không tìm thấy asset.'});
  res.setHeader('Cache-Control','private, max-age=3600');
  return res.sendFile(meta.path);
});
router.get('/creator-assets/:assetId/thumb', (req,res) => {
  if (!requireCreatorUser(req,res)) return;
  const projectId = creatorAssets.safeProjectId(req.query.projectId);
  const meta = creatorAssets.readMeta(projectId,req.params.assetId);
  if (!meta?.thumbnailPath || !fs.existsSync(meta.thumbnailPath)) return res.status(404).end();
  res.setHeader('Cache-Control','private, max-age=3600');
  return res.sendFile(meta.thumbnailPath);
});
router.delete('/creator-assets/:assetId', (req,res) => {
  if (!requireCreatorUser(req,res)) return;
  const projectId = creatorAssets.safeProjectId(req.query.projectId || req.body?.projectId);
  if (!projectId) return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
  const used = (()=>{try{const file=creatorProjectPath(projectId);if(!file||!fs.existsSync(file))return new Set();const record=JSON.parse(fs.readFileSync(file,'utf8'));return new Set((record.snapshot?.data?.plan?.scenes||[]).map(s=>creatorAssets.safeAssetId(s?.assetId)).filter(Boolean));}catch(_){return new Set();}})();
  const assetId = creatorAssets.safeAssetId(req.params.assetId);
  if (used.has(assetId) && String(req.query.force||'') !== '1') return res.status(409).json({success:false,error:'Asset đang được gắn vào storyboard. Gỡ khỏi scene trước hoặc dùng force=1.'});
  if (!creatorAssets.remove(projectId,assetId)) return res.status(404).json({success:false,error:'Không tìm thấy asset.'});
  return res.json({success:true,id:assetId,stats:creatorAssets.stats(projectId)});
});
router.get('/creator-assets/search', async (req,res) => {
  const key = String(process.env.PEXELS_API_KEY || '').trim();
  if (!key) return res.status(503).json({success:false,error:'Chưa cấu hình PEXELS_API_KEY.'});
  const query = String(req.query.q || '').replace(/[\r\n\t]/g,' ').trim().slice(0,120);
  if (query.length < 2) return res.status(400).json({success:false,error:'Từ khóa tìm asset quá ngắn.'});
  const kind = String(req.query.kind || 'video') === 'photo' ? 'photo' : 'video';
  const orientation = ['portrait','landscape','square'].includes(String(req.query.orientation||'')) ? String(req.query.orientation) : 'portrait';
  try {
    const endpoint = kind === 'photo'
      ? `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=${encodeURIComponent(orientation)}&per_page=12`
      : `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${encodeURIComponent(orientation)}&per_page=12`;
    const response = await fetch(endpoint,{headers:{Authorization:key},signal:AbortSignal.timeout(12000)});
    if (!response.ok) throw new Error(`Pexels HTTP ${response.status}`);
    const data = await response.json();
    let results=[];
    if (kind === 'photo') {
      results=(data.photos||[]).map(photo=>({provider:'pexels',kind:'photo',id:String(photo.id),name:`Pexels ${photo.id}`,author:photo.photographer||'',thumbUrl:photo.src?.medium||photo.src?.small||'',sourceUrl:photo.src?.large2x||photo.src?.large||photo.src?.original||'',width:photo.width||null,height:photo.height||null}));
    } else {
      results=(data.videos||[]).map(video=>{const files=(video.video_files||[]).filter(f=>f.link).sort((a,b)=>Math.abs((a.width||720)-720)-Math.abs((b.width||720)-720));const chosen=files.find(f=>String(f.file_type||'').includes('mp4'))||files[0];return {provider:'pexels',kind:'video',id:String(video.id),name:`Pexels ${video.id}`,author:video.user?.name||'',thumbUrl:video.image||'',sourceUrl:chosen?.link||'',width:chosen?.width||video.width||null,height:chosen?.height||video.height||null,duration:video.duration||null};}).filter(x=>x.sourceUrl);
    }
    return res.json({success:true,query,kind,orientation,results});
  } catch (e) { return res.status(502).json({success:false,error:e.message||'Không tìm được asset từ Pexels.'}); }
});
router.post('/creator-assets/import', async (req,res) => {
  const projectId = creatorAssets.safeProjectId(req.body?.projectId);
  const sourceUrl = String(req.body?.sourceUrl || '').trim();
  if (!projectId || !sourceUrl) return res.status(400).json({success:false,error:'Thiếu project/sourceUrl.'});
  let parsed;
  try { parsed = new URL(sourceUrl); } catch (_) { return res.status(400).json({success:false,error:'URL asset không hợp lệ.'}); }
  const host = parsed.hostname.toLowerCase();
  if (!['images.pexels.com','videos.pexels.com'].includes(host)) return res.status(400).json({success:false,error:'Chỉ import URL media trực tiếp từ Pexels.'});
  const current = creatorAssets.stats(projectId);
  if (current.count >= CREATOR_ASSET_MAX_COUNT) return res.status(409).json({success:false,error:'Asset Library đã đạt giới hạn file.'});
  const tmp = path.join(UPLOAD_DIR,`pexels-${crypto.randomBytes(8).toString('hex')}.tmp`);
  try {
    const response = await fetch(sourceUrl,{redirect:'follow',signal:AbortSignal.timeout(30000)});
    if (!response.ok) throw new Error(`Download asset HTTP ${response.status}`);
    const contentLength = Number(response.headers.get('content-length')||0);
    const maxRemote = 180*1024*1024;
    if (contentLength && contentLength > maxRemote) throw new Error('Asset Pexels lớn hơn 180 MB.');
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > maxRemote) throw new Error('Asset Pexels lớn hơn 180 MB.');
    if (current.bytes + body.length > CREATOR_ASSET_MAX_BYTES) throw new Error('Asset Library vượt giới hạn dung lượng project.');
    fs.writeFileSync(tmp,body);
    const contentType = String(response.headers.get('content-type')||'').split(';')[0] || (host.startsWith('images.')?'image/jpeg':'video/mp4');
    const ext = contentType.startsWith('image/') ? '.jpg' : '.mp4';
    const named = `${String(req.body?.name||'pexels-asset').replace(/[^a-zA-Z0-9._-]+/g,'-').slice(0,100) || 'pexels-asset'}${ext}`;
    const fake={path:tmp,originalname:named,mimetype:contentType,size:body.length};
    const result=creatorAssets.ingest(projectId,fake,{tags:['pexels',String(req.body?.query||'').slice(0,40)]});
    return res.status(201).json({success:true,asset:result.record,duplicate:result.duplicate,stats:creatorAssets.stats(projectId)});
  } catch (e) { try{if(fs.existsSync(tmp))fs.rmSync(tmp,{force:true});}catch(_){} return res.status(502).json({success:false,error:e.message||'Không import được asset.'}); }
});

router.post('/creator-assets/cleanup', (req,res) => {
  const projectId = creatorAssets.safeProjectId(req.body?.projectId);
  if (!projectId) return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
  const usedIds = Array.isArray(req.body?.usedIds) ? req.body.usedIds : [];
  const removed = creatorAssets.cleanup(projectId,usedIds);
  return res.json({success:true,removed,stats:creatorAssets.stats(projectId)});
});
router.post('/creator-voice-preview', async (req,res) => {
  const text = String(req.body?.text||'Xin chào, đây là bản nghe thử giọng đọc của QTB.AI Creator.').trim().slice(0,240);
  const voice = String(req.body?.voiceId||'vi-narrator').trim().slice(0,80);
  const speed = clamp(req.body?.speed,0.7,1.4,1);
  if (!ttsService.isVoiceConfigured(voice)) return res.status(503).json({success:false,error:'Chưa cấu hình API key cho giọng đã chọn.'});
  const result = await ttsService.synthesizeSpeech({text,voice,speed,format:'mp3'});
  if (!result.ok) return res.status(503).json({success:false,error:result.error||'Không tạo được voice preview.'});
  return res.json({success:true,url:result.publicUrl,provider:result.provider||'OpenAI',voiceId:voice,speed});
});
router.get('/production-health', (req,res) => {
  const projectId = creatorAssets.safeProjectId(req.query.projectId);
  const assets = projectId ? creatorAssets.stats(projectId) : {count:0,bytes:0};
  const storageStatus = objectStorage.status();
  const mem = process.memoryUsage();
  const load = os.loadavg();
  const freeBytes = diskFreeBytes();
  const queue = creatorQueueSummary();
  const warnings=[];
  if (queue.queued >= Math.round(CREATOR_RENDER_QUEUE_MAX*0.8)) warnings.push('Hàng chờ gần đầy.');
  if (freeBytes != null && freeBytes < 3*1024*1024*1024) warnings.push('Dung lượng trống dưới 3 GB.');
  if (assets.count >= Math.round(CREATOR_ASSET_MAX_COUNT*0.9)) warnings.push('Asset Library gần đạt giới hạn file.');
  if (!storageStatus.ready) warnings.push(`Object storage thiếu cấu hình: ${(storageStatus.missing||[]).join(', ')}`);
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,version:'4.50.0',healthy:warnings.length===0,queue,assets,limits:{queue:CREATOR_RENDER_QUEUE_MAX,assetCount:CREATOR_ASSET_MAX_COUNT,assetBytes:CREATOR_ASSET_MAX_BYTES},system:{cpus:os.cpus()?.length||1,freeMemory:os.freemem(),totalMemory:os.totalmem(),rss:mem.rss,load1:Number(load?.[0]||0),diskFreeBytes:freeBytes},objectStorage:storageStatus,warnings});
});


// ---- Creator Studio unified full-web integration (v3.20) ----
const CREATOR_PROJECT_DIR = path.join(DATA_ROOT, 'creator-projects');
fs.mkdirSync(CREATOR_PROJECT_DIR, { recursive: true });
function safeProjectId(value) {
  const clean = String(value || '').trim();
  return /^[a-zA-Z0-9_-]{6,100}$/.test(clean) ? clean : '';
}
function creatorProjectPath(projectId) {
  const safe = safeProjectId(projectId);
  return safe ? path.join(CREATOR_PROJECT_DIR, `${safe}.json`) : '';
}
function projectShares(projectId){try{return (readMainDB().projectShares||[]).filter(x=>x.projectId===projectId)}catch(_){return []}}
function workspaceIdForProject(projectId){return projectShares(projectId)[0]?.workspaceId||null}
function hasProjectAccess(req,projectId,minRole='viewer'){const shares=projectShares(projectId);const uid=workspacePlatform.currentUserId(req);if(!shares.length)return false;if(!uid)return false;return workspacePlatform.canAccessProject(uid,projectId,minRole)}
function requireCreatorUser(req,res){
  if (process.env.NODE_ENV !== 'production') return true;
  if (workspacePlatform.currentUserId(req)) return true;
  res.status(401).json({success:false,error:'Bạn cần đăng nhập để dùng Creator Studio.'});
  return false;
}
function editableWorkspaceForProject(req,requestedWorkspaceId='',sourceProjectId=''){
  const userId=workspacePlatform.currentUserId(req);
  if(!userId)return {userId:'',workspaceId:null};
  let workspaces=workspacePlatform.listWorkspaces(userId);
  const editable=(ws)=>ws&&['editor','admin','owner'].includes(ws.role);
  let target=workspaces.find(ws=>ws.id===String(requestedWorkspaceId||'')&&editable(ws));
  if(!target&&sourceProjectId){
    const sourceWorkspaceIds=new Set(projectShares(sourceProjectId).map(x=>x.workspaceId));
    target=workspaces.find(ws=>sourceWorkspaceIds.has(ws.id)&&editable(ws));
  }
  if(!target)target=workspaces.find(editable);
  if(!target){
    try{target=workspacePlatform.createWorkspace(userId,'Workspace của tôi');workspaces=[target,...workspaces]}catch(_){}
  }
  return {userId,workspaceId:target?.id||null};
}
function ensureProjectWorkspace(req,projectId,requestedWorkspaceId='',sourceProjectId=''){
  const {userId,workspaceId}=editableWorkspaceForProject(req,requestedWorkspaceId,sourceProjectId);
  if(!userId||!workspaceId)return null;
  if(!projectShares(projectId).some(x=>x.workspaceId===workspaceId))workspacePlatform.shareProject(userId,workspaceId,projectId,'editor');
  return workspaceId;
}
function atomicJsonWrite(file, value) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), 'utf8');
  fs.renameSync(tmp, file);
}
router.get('/studio-runtime', (req, res) => {
  const ff = spawnSync(FFMPEG, ['-version'], { windowsHide:true, encoding:'utf8', timeout:5000 });
  const aiVideoDir = path.join(TEMPLATE_ENGINE_DIR, 'src', 'templates', 'creative', 'ai-video');
  let creatorModules = 0;
  try { creatorModules = fs.readdirSync(aiVideoDir).filter(name => /\.(ts|tsx)$/.test(name)).length; } catch (_) {}
  const requiredModules = ['CreatorStudioWorkspace.tsx','CreatorEditorWorkspace.tsx','RealPreviewPlayer.tsx','TimelineEditor.tsx','SceneInspector.tsx','FinalQualityGatePanel.tsx','RuntimeHealthPanel.tsx','ExportPresetPanel.tsx','BatchGenerationPanel.tsx','VersionHistoryPanel.tsx'];
  const creatorModulesReady = requiredModules.every(name => fs.existsSync(path.join(aiVideoDir,name)));
  const workerFiles = ['render-worker.mjs','render-db.mjs','media-ingest.mjs','media-proxy.mjs','media-thumbnail.mjs','output-store.mjs'];
  const workerReady = workerFiles.every(name => fs.existsSync(path.join(TEMPLATE_ENGINE_DIR,'scripts',name)));
  const remotionReady = fs.existsSync(path.join(TEMPLATE_ENGINE_DIR,'package.json')) && fs.existsSync(TEMPLATE_RENDER_SCRIPT) && fs.existsSync(path.join(TEMPLATE_ENGINE_DIR,'node_modules','@remotion','renderer','package.json'));
  res.setHeader('Cache-Control','no-store');
  res.json({
    success:true,
    integrationVersion:'8.70.0',
    node:process.version,
    creatorModules,
    components:{
      webReady:fs.existsSync(path.resolve(__dirname,'..','..','public','index.html')),
      creatorPageReady:fs.existsSync(path.resolve(__dirname,'..','..','public','video60.html')),
      ffmpegReady:ff.status===0,
      remotionReady,
      creatorModulesReady,
      openaiReady:openai.isConfigured(),
      geminiReady:Boolean(String(process.env.GEMINI_API_KEY||'').trim()),
      pexelsReady:Boolean(String(process.env.PEXELS_API_KEY||'').trim()),
      workerReady,
      projectStoreReady:true,
      renderCenterReady:fs.existsSync(CREATOR_RENDER_WORKER),
    },
    renderQueue:creatorQueueSummary()
  });
});

router.get('/project-session', (req,res)=>{
 if(!requireCreatorUser(req,res))return;
 res.setHeader('Cache-Control','private, no-store');
 res.json({success:true,ownerKey:crypto.createHash('sha256').update(workspacePlatform.currentUserId(req)).digest('hex').slice(0,32)});
});
function requireProjectMediaAccess(req,res,role='viewer'){
 if(!requireCreatorUser(req,res))return false;
 if(!safeProjectId(req.params.projectId)||!hasProjectAccess(req,req.params.projectId,role)){res.status(403).json({success:false,error:'Bạn không có quyền truy cập tệp dự án này.'});return false}return true;
}
router.post('/project/:projectId/files/import',async(req,res)=>{
 if(!requireProjectMediaAccess(req,res,'editor'))return;
 try{
  let source;
  if(req.body?.sourceId){const m=readUpload(req.body.sourceId);if(!m||m.ownerId!==workspacePlatform.currentUserId(req))return res.status(403).json({success:false,error:'Nguồn dựng không thuộc tài khoản hoặc đã hết hạn. Chọn lại nguồn.'});source={path:m.path,name:m.originalName,mime:m.mime}}
  else{const m=resumableUpload.resolve(workspacePlatform.currentUserId(req),String(req.body?.sourceRef||''));if(!m)return res.status(404).json({success:false,error:'Tệp chưa tải xong hoặc không thuộc tài khoản.'});source={path:m.path,name:m.meta.name,mime:m.meta.mime}}
  const asset=await projectMedia.ingest(req.params.projectId,source,{name:req.body?.name,lastModified:req.body?.lastModified,guard:()=>{if(!fs.existsSync(creatorProjectPath(req.params.projectId))||!hasProjectAccess(req,req.params.projectId,'editor')){const e=Error('Dự án không còn khả dụng.');e.status=403;throw e}}});
  res.status(201).json({success:true,asset});
 }catch(e){res.status(e.status||500).json({success:false,error:e.status?e.message:'Không lưu được tệp dự án.'})}
});
router.get('/project/:projectId/files/:assetId',(req,res)=>{
 if(!requireProjectMediaAccess(req,res))return;const m=projectMedia.read(req.params.projectId,req.params.assetId);if(!m)return res.status(404).json({success:false,error:'Không tìm thấy tệp dự án.'});
 res.setHeader('Cache-Control','private, no-store');res.type(m.mime);res.setHeader('X-Content-Type-Options','nosniff');res.sendFile(m.path);
});
router.post('/project/:projectId/render-source',(req,res)=>{
 if(!requireProjectMediaAccess(req,res,'editor'))return;let staged;
 try{if(req.body?.sourceId){const m=readUpload(req.body.sourceId);if(!m||m.ownerId!==workspacePlatform.currentUserId(req))return res.status(403).json({success:false,error:'Nguồn dựng không thuộc tài khoản.'});return res.json({success:true,sourceId:m.id})}const aid=String(req.body?.assetId||'');const m=projectMedia.read(req.params.projectId,aid);if(!m||!m.mime.startsWith('video/'))return res.status(404).json({success:false,error:'Nguồn dựng bị thiếu.'});
  staged=stagedFileFromShared({path:m.path,meta:{name:m.name,mime:m.mime}});const saved=persistUpload(staged,workspacePlatform.currentUserId(req));res.json({success:true,sourceId:saved.id});
 }catch(e){if(staged)cleanupTmp([staged]);res.status(400).json({success:false,error:'Không khôi phục được nguồn dựng. Lưu lại dự án hoặc chọn lại nguồn.'})}
});

router.post('/project/save', (req,res) => {
  try {
    if (!requireCreatorUser(req,res)) return;
    const projectId = safeProjectId(req.body?.projectId);
    if (!projectId) return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
    if (fs.existsSync(creatorProjectPath(projectId)) && !hasProjectAccess(req,projectId,'editor')) return res.status(403).json({success:false,error:'Bạn không có quyền sửa project này.'});
    const snapshot = req.body?.snapshot;
    if (!snapshot || typeof snapshot !== 'object') return res.status(400).json({success:false,error:'Snapshot không hợp lệ.'});
    if(!snapshot.data||typeof snapshot.data!=='object'||Array.isArray(snapshot.data))return res.status(400).json({success:false,error:'Dữ liệu project không hợp lệ.'});
    const music=snapshot.data.creatorSuite?.music;if(music?.assetId){const track=projectMedia.read(projectId,music.assetId);if(!track||!track.mime.startsWith('audio/'))return res.status(409).json({success:false,error:'Nhạc dự án bị thiếu hoặc không thuộc dự án.'});music.volume=Math.max(0,Math.min(1,Number(music.volume)||0));}
    if(snapshot.data.projectFiles)snapshot.data.projectFiles=projectMedia.validate(projectId,snapshot.data.projectFiles);
    const serialized = JSON.stringify(snapshot);
    if (Buffer.byteLength(serialized,'utf8') > 2 * 1024 * 1024) return res.status(413).json({success:false,error:'Snapshot quá lớn.'});
    const file = creatorProjectPath(projectId);
    let existingRecord = null;
    try { existingRecord = JSON.parse(fs.readFileSync(file,'utf8')); } catch (_) {}
    const revision = Number(existingRecord?.revision || 0);
    const saveId=/^[a-f0-9]{32}$/.test(String(req.body?.saveId||''))?req.body.saveId:null;
    const saveHash=crypto.createHash('sha256').update(JSON.stringify([req.body?.name||'',snapshot])).digest('hex');
    if(saveId&&existingRecord?.lastSaveId===saveId){if(existingRecord.saveHash!==saveHash)return res.status(409).json({success:false,code:'SAVE_ID_REUSED',error:'Mã lượt lưu đã dùng cho nội dung khác.'});return res.json({success:true,projectId,revision,updatedAt:existingRecord.updatedAt,workspaceId:workspaceIdForProject(projectId),replayed:true})}
    const hasBaseRevision = Number.isInteger(Number(req.body?.baseRevision)) && Number(req.body?.baseRevision) >= 0;
    const baseRevision = hasBaseRevision ? Number(req.body.baseRevision) : null;
    if ((existingRecord&&!hasBaseRevision)||(hasBaseRevision && baseRevision !== revision)) {
      return res.status(409).json({success:false,code:'REVISION_CONFLICT',error:'Project đã được thay đổi ở tab hoặc thiết bị khác.',projectId,revision,updatedAt:Number(existingRecord?.updatedAt||0)});
    }
    const requestedName = String(req.body?.name || '').replace(/[\r\n\t]/g,' ').trim().slice(0,120);
    const currentName = String(existingRecord?.name || '');
    const workspaceId=ensureProjectWorkspace(req,projectId,req.body?.workspaceId||'');
    if(!workspaceId)return res.status(503).json({success:false,error:'Chưa tạo được Workspace để bảo vệ dự án. Thử lưu lại.'});
    const record = {projectId,name:requestedName||currentName||'Creator Project',revision:revision+1,updatedAt:Date.now(),snapshot,lastSaveId:saveId,saveHash};
    try{atomicJsonWrite(file,record)}catch(e){if(!existingRecord)try{workspacePlatform.purgeProjectShares(workspacePlatform.currentUserId(req),projectId)}catch(_){}throw e}
    res.json({success:true,projectId,revision:record.revision,updatedAt:record.updatedAt,workspaceId});
  } catch (e) { res.status(e.status||500).json({success:false,error:e.status?e.message:'Không lưu được project.'}); }
});
router.get('/project/:projectId', (req,res) => {
  try {
    if (!requireCreatorUser(req,res)) return;
    const file = creatorProjectPath(req.params.projectId);
    if (!file) return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
    if (!fs.existsSync(file)) return res.status(404).json({success:false,error:'Chưa có autosave trên server.'});
    if (!hasProjectAccess(req,req.params.projectId,'viewer')) return res.status(403).json({success:false,error:'Bạn không có quyền xem project này.'});
    res.setHeader('Cache-Control','no-store');
    res.json({success:true,...JSON.parse(fs.readFileSync(file,'utf8'))});
  } catch (e) { res.status(500).json({success:false,error:e.message||'Không đọc được project.'}); }
});

// ---- Creator Complete v4.00: Project Library + Template Presets ----
router.get('/projects', (req,res) => {
  if (!requireCreatorUser(req,res)) return;
  const limit = Math.max(1,Math.min(100,Number(req.query.limit||50)||50));
  const rows = [];
  try {
    for (const ent of fs.readdirSync(CREATOR_PROJECT_DIR,{withFileTypes:true})) {
      if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
      try {
        const record = JSON.parse(fs.readFileSync(path.join(CREATOR_PROJECT_DIR,ent.name),'utf8'));
        if (!safeProjectId(record.projectId)) continue;
        if (!hasProjectAccess(req,record.projectId,'viewer')) continue;
        const data = record.snapshot?.data || {};
        rows.push({projectId:record.projectId,name:String(record.name||'Creator Project').slice(0,120),revision:Number(record.revision||0),updatedAt:Number(record.updatedAt||record.snapshot?.at||0),sceneCount:Array.isArray(data.plan?.scenes)?data.plan.scenes.length:0,ratio:data.ratio||'9:16',templateId:data.plan?.templateId||null,article:String(data.article||'').slice(0,160)});
      } catch (_) {}
    }
  } catch (_) {}
  rows.sort((a,b)=>b.updatedAt-a.updatedAt);
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,projects:rows.slice(0,limit)});
});
router.post('/project/:projectId/rename', (req,res) => {
  try {
    if (!requireCreatorUser(req,res)) return;
    const file = creatorProjectPath(req.params.projectId);
    const name = String(req.body?.name||'').replace(/[\r\n\t]/g,' ').trim().slice(0,120);
    if (!file || !name) return res.status(400).json({success:false,error:'Project/name không hợp lệ.'});
    if (!hasProjectAccess(req,req.params.projectId,'editor')) return res.status(403).json({success:false,error:'Bạn không có quyền sửa project này.'});
    if (!fs.existsSync(file)) return res.status(404).json({success:false,error:'Không tìm thấy project.'});
    const record = JSON.parse(fs.readFileSync(file,'utf8')); record.name=name; record.revision=Number(record.revision||0)+1; record.lastSaveId=null; record.updatedAt=Date.now(); atomicJsonWrite(file,record);
    return res.json({success:true,projectId:record.projectId,name,updatedAt:record.updatedAt});
  } catch (e) { return res.status(500).json({success:false,error:e.message||'Không đổi tên được project.'}); }
});
router.post('/project/:projectId/duplicate', (req,res) => {
  try {
    if (!requireCreatorUser(req,res)) return;
    const file = creatorProjectPath(req.params.projectId);
    if (!file || !fs.existsSync(file)) return res.status(404).json({success:false,error:'Không tìm thấy project.'});
    if (!hasProjectAccess(req,req.params.projectId,'viewer')) return res.status(403).json({success:false,error:'Bạn không có quyền xem project này.'});
    const source = JSON.parse(fs.readFileSync(file,'utf8'));
    const projectId = `local-${crypto.randomUUID()}`;
    const name = String(req.body?.name || `${source.name||'Creator Project'} - Copy`).replace(/[\r\n\t]/g,' ').trim().slice(0,120);
    const record = {...source,projectId,name,revision:1,lastSaveId:null,saveHash:null,updatedAt:Date.now(),snapshot:{...source.snapshot,projectId,reason:'duplicate',at:Date.now()}};
    const targetWorkspace=ensureProjectWorkspace(req,projectId,req.body?.workspaceId||'',req.params.projectId);if(!targetWorkspace)return res.status(503).json({success:false,error:'Chưa tạo được Workspace cho bản sao.'});
    try{projectMedia.duplicate(req.params.projectId,projectId);creatorAssets.duplicateProject(req.params.projectId,projectId);atomicJsonWrite(creatorProjectPath(projectId),record)}catch(e){projectMedia.remove(projectId);creatorAssets.removeProject(projectId);try{workspacePlatform.purgeProjectShares(workspacePlatform.currentUserId(req),projectId)}catch(_){}throw e}
    return res.status(201).json({success:true,projectId,name,updatedAt:record.updatedAt,workspaceId:targetWorkspace});
  } catch (e) { return res.status(500).json({success:false,error:e.message||'Không nhân bản được project.'}); }
});
router.delete('/project/:projectId', (req,res) => {
  try {
    if (!requireCreatorUser(req,res)) return;
    const file = creatorProjectPath(req.params.projectId);
    if (!file) return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
    if (!fs.existsSync(file)) return res.status(404).json({success:false,error:'Không tìm thấy project.'});
    if (!hasProjectAccess(req,req.params.projectId,'editor')) return res.status(403).json({success:false,error:'Bạn không có quyền xóa project này.'});
    const activeProjectJobs=fs.readdirSync(CREATOR_RENDER_JOB_DIR,{withFileTypes:true}).filter(e=>e.isDirectory()).some(e=>{const job=readCreatorRenderStatus(e.name);return job?.projectId===req.params.projectId&&['queued','running'].includes(job.status)});
    if(activeProjectJobs)return res.status(409).json({success:false,error:'Chờ hoặc hủy tác vụ render của dự án trước khi xóa.'});
    fs.rmSync(file,{force:true});
    projectMedia.remove(req.params.projectId);creatorAssets.removeProject(req.params.projectId);
    const userId=workspacePlatform.currentUserId(req);
    let removedShares=0;
    try{removedShares=workspacePlatform.purgeProjectShares(userId,req.params.projectId);}catch(_){}
    return res.json({success:true,projectId:req.params.projectId,removedShares});
  } catch (e) { return res.status(500).json({success:false,error:e.message||'Không xóa được project.'}); }
});

const CREATOR_TEMPLATE_PRESET_DIR = path.join(DATA_ROOT,'creator-template-presets');
fs.mkdirSync(CREATOR_TEMPLATE_PRESET_DIR,{recursive:true});
function creatorPresetPath(presetId) { const safe=safeId(presetId); return safe?path.join(CREATOR_TEMPLATE_PRESET_DIR,`${safe}.json`):''; }
router.get('/template-presets', (req,res) => {
  if (!requireCreatorUser(req,res)) return;
  const projectId = safeProjectId(req.query.projectId) || '';
  const templateId = String(req.query.templateId||'').trim();
  const rows=[];
  try {
    for (const ent of fs.readdirSync(CREATOR_TEMPLATE_PRESET_DIR,{withFileTypes:true})) {
      if (!ent.isFile() || !/^[a-f0-9]{20}\.json$/i.test(ent.name)) continue;
      try { const x=JSON.parse(fs.readFileSync(path.join(CREATOR_TEMPLATE_PRESET_DIR,ent.name),'utf8')); if(projectId&&x.projectId!==projectId)continue;if(templateId&&x.templateId!==templateId)continue;rows.push(x); } catch(_) {}
    }
  } catch(_) {}
  rows.sort((a,b)=>Number(b.updatedAt||0)-Number(a.updatedAt||0));
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,presets:rows.slice(0,100)});
});
router.post('/template-presets', (req,res) => {
  try {
    if (!requireCreatorUser(req,res)) return;
    const projectId=safeProjectId(req.body?.projectId)||null;
    const templateId=templateIdFrom(req.body?.templateId);
    if(!templateId || !getTemplateContract(templateId)) return res.status(400).json({success:false,error:'Template không hợp lệ.'});
    const name=String(req.body?.name||'Template preset').replace(/[\r\n\t]/g,' ').trim().slice(0,100)||'Template preset';
    const data=normalizeTemplateData(templateId,req.body?.data||{});
    const style=req.body?.style&&typeof req.body.style==='object'?req.body.style:{};
    const idValue=id(); const now=Date.now();
    const record={id:idValue,projectId,templateId,name,data,style,createdAt:now,updatedAt:now};
    const serialized=JSON.stringify(record); if(Buffer.byteLength(serialized,'utf8')>512*1024)return res.status(413).json({success:false,error:'Preset quá lớn.'});
    atomicJsonWrite(creatorPresetPath(idValue),record);
    return res.status(201).json({success:true,preset:record});
  } catch(e) { return res.status(500).json({success:false,error:e.message||'Không lưu được preset.'}); }
});
router.delete('/template-presets/:presetId', (req,res) => {
  try { if (!requireCreatorUser(req,res)) return; const file=creatorPresetPath(req.params.presetId); if(!file||!fs.existsSync(file))return res.status(404).json({success:false,error:'Không tìm thấy preset.'});fs.rmSync(file,{force:true});return res.json({success:true,id:req.params.presetId}); }
  catch(e){return res.status(500).json({success:false,error:e.message||'Không xóa được preset.'});}
});


// ---- Creator v5.00: reliability, media planning, smart-render/cloud health ----
router.get('/v500/status', (req,res) => {
  res.setHeader('Cache-Control','no-store');
  res.json({success:true,...creatorV500.health()});
});
router.post('/v500/checkpoint', (req,res) => {
  try {
    const projectId=safeProjectId(req.body?.projectId);
    if(!projectId) return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
    const cp=creatorV500.checkpoint(projectId,req.body?.snapshot||{},req.body?.label||'Checkpoint');
    return res.status(201).json({success:true,checkpoint:cp});
  } catch(e){return res.status(500).json({success:false,error:e.message||'Không tạo được checkpoint.'});}
});
router.get('/v500/checkpoints/:projectId', (req,res) => {
  const projectId=safeProjectId(req.params.projectId);if(!projectId)return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
  res.setHeader('Cache-Control','no-store');return res.json({success:true,checkpoints:creatorV500.listCheckpoints(projectId)});
});
router.get('/v500/checkpoint/:projectId/:checkpointId', (req,res) => {
  const projectId=safeProjectId(req.params.projectId);if(!projectId)return res.status(400).json({success:false,error:'Project ID không hợp lệ.'});
  const cp=creatorV500.readCheckpoint(projectId,req.params.checkpointId);if(!cp)return res.status(404).json({success:false,error:'Không tìm thấy checkpoint.'});
  res.setHeader('Cache-Control','no-store');return res.json({success:true,checkpoint:cp});
});
router.post('/v500/media-plan', (req,res) => {
  try { return res.json({success:true,plan:creatorV500.mediaPlan({scenes:req.body?.scenes,assets:req.body?.assets})}); }
  catch(e){return res.status(500).json({success:false,error:e.message||'Không lập được media plan.'});}
});
router.post('/v500/diagnostics', (req,res) => {
  try { const d=creatorV500.diagnostics({projectId:safeProjectId(req.body?.projectId)||null}); return res.json({success:true,diagnostic:{id:d.id,report:d.report}}); }
  catch(e){return res.status(500).json({success:false,error:e.message||'Không tạo được diagnostics.'});}
});


// ---- v5.30 Public API bridge: reuse the exact Creator render queue/worker ----
async function enqueueExternalCreatorRender(input={}) {
  if (creatorRenderQueue.length >= CREATOR_RENDER_QUEUE_MAX) { const e=new Error(`Hàng chờ đã đạt giới hạn ${CREATOR_RENDER_QUEUE_MAX} job.`); e.status=429; throw e; }
  const plan=input.plan;
  if(!plan || !Array.isArray(plan.scenes) || !plan.scenes.length){const e=new Error('Chưa có storyboard để render.');e.status=400;throw e;}
  const sourcePath=path.resolve(String(input.sourcePath||''));
  if(!sourcePath || !fs.existsSync(sourcePath)){const e=new Error('Source video không tồn tại.');e.status=400;throw e;}
  const templateId=templateIdFrom(input.templateId || plan.templateId);
  const templateContract=templateId?getTemplateContract(templateId):null;
  if(templateId && !templateContract){const e=new Error('Template không có render contract.');e.status=400;throw e;}
  const ratio=templateId?'9:16':(['9:16','16:9','1:1','4:5'].includes(input.ratio)?input.ratio:'9:16');
  const projectId=safeProjectId(input.projectId)||null;
  const workspaceId=/^[a-zA-Z0-9_-]{6,120}$/.test(String(input.workspaceId||''))?String(input.workspaceId):null;
  const jobId=id(); const jobDir=creatorRenderJobDir(jobId); const assetsDir=path.join(jobDir,'assets'); fs.mkdirSync(assetsDir,{recursive:true});
  const persistentIds=[...new Set((plan.scenes||[]).map(scene=>creatorAssets.safeAssetId(scene?.assetId)).filter(Boolean))];
  const assets=[]; if(projectId){for(const assetId of persistentIds){const resolved=creatorAssets.resolve(projectId,assetId);if(resolved)assets.push(resolved);}}
  let voiceover=null;
  const creatorSuite=input.creatorSuite&&typeof input.creatorSuite==='object'?input.creatorSuite:{};
  const voiceSettings=creatorSuite?.voice&&typeof creatorSuite.voice==='object'?creatorSuite.voice:{};
  if(['tts','mix'].includes(String(voiceSettings.mode||'source'))){
    const script=String(voiceSettings.script||(plan.scenes||[]).map(scene=>scene.voiceText||scene.narration||scene.caption||'').join(' ')).replace(/\s+/g,' ').trim().slice(0,5000);
    if(!script){const e=new Error('Voice Studio đang ở chế độ TTS nhưng chưa có lời thoại.');e.status=400;throw e;}
    const ttsResult=await ttsService.synthesizeSpeech({text:script,voice:String(voiceSettings.voiceId||'vi-narrator'),speed:clamp(voiceSettings.speed,0.7,1.4,1),format:'mp3'});
    if(!ttsResult.ok||!ttsResult.filePath||!fs.existsSync(ttsResult.filePath)){const e=new Error(ttsResult.error||'Không tạo được voiceover TTS.');e.status=400;throw e;}
    const voicePath=path.join(jobDir,'voiceover.mp3');fs.copyFileSync(ttsResult.filePath,voicePath);try{fs.rmSync(ttsResult.filePath,{force:true});}catch(_){}
    voiceover={path:voicePath,provider:ttsResult.provider||'OpenAI',voiceId:String(voiceSettings.voiceId||'vi-narrator'),speed:clamp(voiceSettings.speed,0.7,1.4,1)};
  }
  const templateData=templateId?normalizeTemplateData(templateId,input.templateData||plan.templateData||{}):{};
  const spec={id:jobId,createdAt:Date.now(),projectId,workspaceId,label:String(input.label||'API render').slice(0,120),batchGroup:null,exportPreset:String(input.exportPreset||'').slice(0,40)||null,priority:normalizeRenderPriority(input.priority),source:{id:`api-${jobId}`,path:sourcePath,originalName:path.basename(sourcePath),mime:String(input.sourceMime||'video/mp4')},plan,style:input.style&&typeof input.style==='object'?input.style:{},creatorSuite,music,voiceover,templateId,templateContractVersion:templateContract?.version||null,templateData,ratio,previewSeconds:clamp(input.previewSeconds,0,15,0),assets};
  fs.writeFileSync(creatorRenderSpecPath(jobId),JSON.stringify(spec,null,2),'utf8');
  writeCreatorRenderStatus(jobId,{id:jobId,projectId,workspaceId,label:spec.label,priority:spec.priority,status:'queued',stage:'queued',progress:1,createdAt:Date.now(),updatedAt:Date.now(),startedAt:null,finishedAt:null,templateId:templateId||null,preview:spec.previewSeconds>0,ratio,scenes:plan.scenes.length,sourceName:path.basename(sourcePath),voiceMode:voiceover?'tts':'source',persistentAssets:persistentIds.length,logs:[]},'Public API render job đã được tạo.');
  enqueueCreatorRender(jobId,{priority:spec.priority});
  return publicCreatorRenderStatus(readCreatorRenderStatus(jobId));
}
router._creatorInternals={enqueueExternalCreatorRender,readCreatorRenderStatus,publicCreatorRenderStatus,creatorRenderJobDir};

module.exports = router;
