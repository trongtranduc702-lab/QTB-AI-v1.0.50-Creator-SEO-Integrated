'use strict';
const sceneQuality = require('../../public/js/qtb-scene-quality');

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { DATA_ROOT, OUTPUTS_DIR } = require('../storage');
const { getTemplateContract, normalizeTemplateData } = require('../services/template-contracts');
const renderProfile = require('../services/creator-render-profile');
const sourceFraming = require('../services/source-framing');

const subtitleCues=require('../../public/js/qtb-subtitle-cues');
const {buildCaptions,karaokeText}=require('../services/caption-audio-sync');
const speechTiming=require('../services/openai-core');
const FFMPEG = String(process.env.FFMPEG_PATH || 'ffmpeg').trim();
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const TEMPLATE_ENGINE_DIR = path.join(PROJECT_ROOT, 'template-engine');
const TEMPLATE_RENDER_SCRIPT = path.join(TEMPLATE_ENGINE_DIR, 'scripts', 'render-video60-template.mjs');
const TEMPLATE_PUBLIC_DIR = path.join(TEMPLATE_ENGINE_DIR, 'public', 'video60-jobs');
const SCENE_CACHE_DIR = path.join(DATA_ROOT, 'video60-scene-cache');
const TEMPLATE_LOCKS_PATH = path.join(TEMPLATE_ENGINE_DIR, 'src', 'templates', 'template-locks.json');
const CREATOR_RENDER_DIR = path.join(DATA_ROOT, 'creator-render-jobs');

const TEMPLATE_LOCKS = (() => {
  try { return JSON.parse(fs.readFileSync(TEMPLATE_LOCKS_PATH, 'utf8')); }
  catch (_) { return {defaults:{creative:{},news:{}},templates:{}}; }
})();

fs.mkdirSync(OUTPUTS_DIR, {recursive:true});
fs.mkdirSync(TEMPLATE_PUBLIC_DIR, {recursive:true});
fs.mkdirSync(SCENE_CACHE_DIR, {recursive:true});
fs.mkdirSync(CREATOR_RENDER_DIR, {recursive:true});

function safeJobId(value) {
  const clean = String(value || '').trim();
  return /^[a-f0-9]{20}$/i.test(clean) ? clean : '';
}
function clamp(n, min, max, fallback) {
  n = Number(n);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
function atomicJsonWrite(file, value) {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; }
}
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
function fallbackCamera(effect) {
  return ({zoom_in:'push_in', zoom_out:'pull_out', punch:'crash_zoom', pan:'pan_right'})[String(effect || '')] || 'static';
}
function ratioSize(ratio) { return renderProfile.ratioSize(ratio, false); }
function escapeSrtText(s) { return String(s || '').replace(/\r?\n/g, ' ').trim(); }
function srtTime(sec) {
  let ms = Math.max(0, Math.round(Number(sec || 0) * 1000));
  const h = Math.floor(ms/3600000); ms%=3600000;
  const m = Math.floor(ms/60000); ms%=60000;
  const s = Math.floor(ms/1000); const x = ms%1000;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')},${String(x).padStart(3,'0')}`;
}
function ff(args, timeout=300000, cwd=null) {
  const r = spawnSync(FFMPEG, args, {windowsHide:true, encoding:'utf8', timeout, ...(cwd ? {cwd} : {})});
  if (r.status !== 0) {
    const tail = String(r.stderr || r.stdout || '').split('\n').slice(-10).join(' ').slice(0,1200);
    throw new Error(`FFmpeg lỗi: ${tail || `exit ${r.status}`}`);
  }
}
function hasAudioTrack(filePath) {
  const ffprobe = String(process.env.FFPROBE_PATH || 'ffprobe').trim();
  const r = spawnSync(ffprobe, ['-v','error','-select_streams','a:0','-show_entries','stream=index','-of','csv=p=0',filePath], {windowsHide:true,encoding:'utf8',timeout:10000});
  return r.status === 0 && Boolean(String(r.stdout || '').trim());
}
const sceneRenderer=require('../services/creator-scene-renderer');
function makeScene(args){return sceneRenderer.makeScene({...args,ff,hasAudioTrack})}
function safeAssFontName(value) {
  const cleaned = String(value || 'Arial').replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 48).trim();
  return cleaned || 'Arial';
}
function subtitlePointPx(config = {}, ratio = '9:16') {
  const [w,h] = ratioSize(ratio);
  return {x:Math.round(clamp(config.x,0.05,0.95,0.5)*w),y:Math.round(clamp(config.y,0.05,0.95,0.86)*h)};
}
function subtitleStyle(style, ratio, config = {}) {
  const pos = String(config.position || style?.captionPosition || 'bottom');
  const alignment = pos === 'top' ? 8 : pos === 'center' ? 5 : 2;
  const caption = String(config.preset || style?.captionStyle || '').toLowerCase();
  const baseSize = ratio === '16:9' ? 22 : ratio === '1:1' ? 20 : 18;
  const fontSize = Math.round(clamp(config.fontSize, 12, 72, baseSize));
  const fontName = safeAssFontName(config.fontFamily);
  const bold = config.bold === false ? 0 : (config.bold === true || /(bold|headline|viral|emotional|karaoke)/.test(caption) ? 1 : 0);
  const marginV = Math.round(clamp(config.marginV, 20, 220, pos === 'top' ? 55 : pos === 'center' ? 20 : 70));
  const outline = clamp(config.outline, 0, 6, 1);
  return `FontName=${fontName},FontSize=${fontSize},Bold=${bold},PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3,Outline=${outline},Shadow=0,Alignment=${alignment},MarginV=${marginV}`;
}
function assAnimationTag(item, point, custom) {
  const mode = String(item?.animation || 'none');
  if (mode === 'fade') return '{\\fad(140,140)}';
  if (mode === 'pop') return '{\\fscx82\\fscy82\\fad(80,120)\\t(0,220,\\fscx112\\fscy112)\\t(220,340,\\fscx100\\fscy100)}';
  if (mode === 'slide_up' && custom) return `{\\move(${point.x},${point.y+70},${point.x},${point.y},0,260)\\fad(90,120)}`;
  if (mode === 'slide_up') return '{\\fad(100,130)}';
  return '';
}
function standardAss(subtitleScenes, ratio, config = {}) {
  const pos = String(config.position || 'bottom');
  const custom = config.customPosition === true;
  const alignment = custom ? 5 : (pos === 'top' ? 8 : pos === 'center' ? 5 : 2);
  const baseSize = ratio === '16:9' ? 22 : ratio === '1:1' ? 20 : 18;
  const fontSize = Math.round(clamp(config.fontSize,12,72,baseSize));
  const fontName = safeAssFontName(config.fontFamily);
  const caption = String(config.preset || '').toLowerCase();
  const bold = config.bold === false ? 0 : (config.bold === true || /(bold|headline|viral|emotional|karaoke)/.test(caption) ? -1 : 0);
  const marginV = Math.round(clamp(config.marginV,20,220,pos === 'top' ? 55 : pos === 'center' ? 20 : 70));
  const outline = clamp(config.outline,0,6,1);
  const [playResX,playResY] = ratioSize(ratio);
  const point = subtitlePointPx(config,ratio);
  const header = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${playResX}\nPlayResY: ${playResY}\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\nStyle: Default,${fontName},${fontSize},&H00FFFFFF,&H00FFFFFF,&H80000000,&H5A000000,${bold},0,0,0,100,100,0,0,3,${outline},0,${alignment},40,40,${marginV},1\n\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n`;
  const rows = subtitleScenes.map(item => {
    const text = assEscape(item.text), anim = assAnimationTag(item, point, custom);
    const positioned = custom ? `${anim}{\\pos(${point.x},${point.y})}${text}` : `${anim}${text}`;
    return `Dialogue: 0,${assTime(item.start)},${assTime(item.end)},Default,,0,0,0,,${positioned}`;
  }).join('\n');
  return header + rows + '\n';
}
function assTime(sec) {
  const total = Math.max(0, Number(sec || 0));
  const h = Math.floor(total / 3600); const m = Math.floor((total % 3600) / 60); const s = total % 60;
  return `${h}:${String(m).padStart(2,'0')}:${s.toFixed(2).padStart(5,'0')}`;
}
function assEscape(text) {
  return String(text || '').replace(/[{}]/g, '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\N').trim();
}
function karaokeAss(subtitleScenes, ratio, config = {}) {
  const pos = String(config.position || 'bottom');
  const custom = config.customPosition === true;
  const alignment = custom ? 5 : (pos === 'top' ? 8 : pos === 'center' ? 5 : 2);
  const baseSize = ratio === '16:9' ? 42 : ratio === '1:1' ? 38 : 34;
  const fontSize = Math.round(clamp(config.fontSize, 18, 72, baseSize));
  const marginV = Math.round(clamp(config.marginV, 30, 260, pos === 'top' ? 100 : pos === 'center' ? 30 : 120));
  const fontName = safeAssFontName(config.fontFamily);
  const [playResX, playResY] = ratioSize(ratio);
  const point = subtitlePointPx(config,ratio);
  const header = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${playResX}\nPlayResY: ${playResY}\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\nStyle: Default,${fontName},${fontSize},&H00FFFFFF,&H0000D7FF,&H90000000,&H60000000,-1,0,0,0,100,100,0,0,1,3,0,${alignment},60,60,${marginV},1\n\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n`;
  const rows = subtitleScenes.map((item) => {
    const text = karaokeText(item, assEscape);
    const anim = assAnimationTag(item, point, custom);
    const positioned = custom ? `${anim}{\\pos(${point.x},${point.y})}${text}` : `${anim}${text}`;
    return `Dialogue: 0,${assTime(item.start)},${assTime(item.end)},Default,,0,0,0,,${positioned}`;
  }).join('\n');
  return header + rows + '\n';
}

if (require.main !== module) {
  module.exports = {safeAssFontName, subtitlePointPx, subtitleStyle, standardAss, karaokeAss, assAnimationTag, ...sceneRenderer};
} else {
const jobId = safeJobId(process.argv[2]);
if (!jobId) {
  console.error('Usage: node server/workers/video60-render-job.js <20-char-job-id>');
  process.exit(2);
}
const jobDir = path.join(CREATOR_RENDER_DIR, jobId);
const specPath = path.join(jobDir, 'spec.json');
const statusPath = path.join(jobDir, 'status.json');
const spec = readJson(specPath);
if (!spec || spec.id !== jobId) {
  console.error('Render job spec missing or invalid.');
  process.exit(2);
}

let status = readJson(statusPath, {id:jobId,status:'queued',progress:0,logs:[]});
function writeStatus(patch = {}, logMessage = '', level = 'info') {
  const now = Date.now();
  status = {...status, ...patch, id:jobId, updatedAt:now};
  if (!status.startedAt && status.status === 'running') status.startedAt = now;
  if (logMessage) {
    const logs = Array.isArray(status.logs) ? status.logs.slice(-99) : [];
    logs.push({at:now, level, message:String(logMessage).slice(0,800)});
    status.logs = logs;
  }
  atomicJsonWrite(statusPath, status);
}
function fail(error) {
  const message = String(error?.message || error || 'Render thất bại.').slice(0,1800);
  writeStatus({status:'failed',stage:'failed',progress:Math.min(99, Number(status.progress)||0),error:message,finishedAt:Date.now()}, message, 'error');
}

(async()=>{
try {
  const source = spec.source;
  const plan = spec.plan;
  const style = spec.style || {};
  const creatorSuite = spec.creatorSuite && typeof spec.creatorSuite === 'object' ? spec.creatorSuite : {};
  const subtitleConfig = creatorSuite.subtitles && typeof creatorSuite.subtitles === 'object' ? creatorSuite.subtitles : {};
  const voiceConfig = creatorSuite.voice && typeof creatorSuite.voice === 'object' ? creatorSuite.voice : {};
  const audioSync = subtitleConfig.enabled !== false && !['scene','manual'].includes(subtitleConfig.sync);
  if(audioSync&&!speechTiming.isConfigured())throw new Error('Đồng bộ phụ đề theo âm thanh cần dịch vụ nhận dạng giọng nói đã cấu hình. Kiểm tra cấu hình máy chủ hoặc chọn Phụ đề theo cảnh trong Voice Studio.');
  const templateId = String(spec.templateId || '').trim();
  const ratio = templateId ? '9:16' : (['9:16','16:9','1:1','4:5'].includes(spec.ratio) ? spec.ratio : '9:16');
  const previewSeconds = clamp(spec.previewSeconds, 0, 15, 0);
  const assets = Array.isArray(spec.assets) ? spec.assets.filter(x => x && x.path && fs.existsSync(x.path)) : [];
  const assetById = new Map(assets.filter(x=>x.id).map(x=>[String(x.id),x]));
  const uploadAssets = assets.filter(x=>Number.isInteger(x.uploadIndex)).sort((a,b)=>a.uploadIndex-b.uploadIndex);
  if (!source?.path || !fs.existsSync(source.path)) throw new Error('Video nguồn không còn tồn tại. Hãy tạo storyboard lại.');
  if (!plan || !Array.isArray(plan.scenes) || !plan.scenes.length) throw new Error('Storyboard trống, không thể render.');

  const templateLock = templateLockFor(templateId);
  const templateContract = templateId ? getTemplateContract(templateId) : null;
  if (templateId && !templateContract) throw new Error(`Template ${templateId} chưa có contract render.`);
  if (templateContract && spec.templateContractVersion && Number(spec.templateContractVersion) !== Number(templateContract.version)) {
    throw new Error('Template đã được cập nhật. Hãy chọn lại mẫu trước khi xuất video.');
  }
  const templateData = templateId ? normalizeTemplateData(templateId, spec.templateData || plan.templateData || {}) : {};
  if (templateId && !fs.existsSync(TEMPLATE_RENDER_SCRIPT)) throw new Error('Thiếu script render Remotion của template-engine.');

  const outDir = path.join(OUTPUTS_DIR, `video60_job_${jobId}`);
  const stagedTemplateDir = path.join(TEMPLATE_PUBLIC_DIR, jobId);
  fs.rmSync(outDir, {recursive:true, force:true});
  fs.mkdirSync(outDir, {recursive:true});
  fs.rmSync(stagedTemplateDir, {recursive:true, force:true});

  writeStatus({status:'running',stage:'prepare',progress:5,error:null,outputUrl:null,outputName:null}, 'Đã nhận job. Đang kiểm tra media và storyboard.');

  const isPreview = previewSeconds > 0 || spec.previewSceneIndex != null;
  const size = renderProfile.ratioSize(ratio, isPreview);
  const sceneFiles = [];
  const renderedScenes = [];
  let cacheReused = 0;
  let timeline = 0;
  const srt = [];
  const subtitleScenes = [];
  const planned = Math.min(18, plan.scenes.length);
  const forceRerenderScenes = new Set((Array.isArray(spec.forceRerenderScenes) ? spec.forceRerenderScenes : []).map(Number).filter(i=>Number.isInteger(i)&&i>=0&&i<planned));
  if (forceRerenderScenes.size) writeStatus({}, `Quality repair: bỏ scene cache cho cảnh ${[...forceRerenderScenes].map(i=>i+1).join(', ')}.`, 'warn');

  for (let i=0; i<planned; i+=1) {
    if (previewSeconds > 0 && timeline >= previewSeconds - 0.01) break;
    const scene = {...plan.scenes[i]};
    const originalDuration = Math.max(0.8, Number(scene.end)-Number(scene.start));
    if (previewSeconds > 0) scene.end = Number(scene.start) + Math.min(originalDuration, Math.max(0.8, previewSeconds - timeline));
    const out = path.join(outDir, `scene-${String(i+1).padStart(3,'0')}.mp4`);
    const asset = scene.assetId && assetById.has(String(scene.assetId)) ? assetById.get(String(scene.assetId)) : (scene.useMedia && Number.isInteger(scene.assetIndex) && scene.assetIndex >= 0 ? uploadAssets[scene.assetIndex] : null);
    const cacheKey = crypto.createHash('sha256').update(JSON.stringify({renderProfile:renderProfile.VERSION,size,preview:isPreview,sourceId:source.id||'', scene, ratio, style, asset:asset?{id:asset.id||null,hash:asset.hash||null,name:asset.name,size:asset.size,mime:asset.mime}:null})).digest('hex');
    const cachedScene = path.join(SCENE_CACHE_DIR, `${cacheKey}.mp4`);
    const pct = 12 + Math.round((i / Math.max(1, planned)) * 48);
    writeStatus({status:'running',stage:'scenes',progress:pct,currentScene:i+1,totalScenes:planned}, `Đang dựng cảnh ${i+1}/${planned}${asset ? ` với B-roll ${asset.name || ''}` : ''}.`);
    if (fs.existsSync(cachedScene) && !forceRerenderScenes.has(i)) {
      fs.copyFileSync(cachedScene, out);
      cacheReused += 1;
      writeStatus({}, `Cảnh ${i+1}: dùng scene cache.`);
    } else {
      if (forceRerenderScenes.has(i)) writeStatus({}, `Cảnh ${i+1}: Quality Gate yêu cầu render fresh (cache bypass).`, 'warn');
      makeScene({sourcePath:source.path, asset, scene, outPath:out, size, style, preview:isPreview});
      try { fs.copyFileSync(out, cachedScene); } catch (_) {}
    }
    sceneFiles.push(out);
    renderedScenes.push(scene);
    const dur = Math.max(0.8, Number(scene.end)-Number(scene.start));
    if (escapeSrtText(scene.caption)) {
      const tt = scene.textTiming && typeof scene.textTiming === 'object' ? scene.textTiming : {};
      const textStart = clamp(tt.start,0,Math.max(0,dur-.05),0);
      const textEnd = clamp(tt.end,textStart+.05,dur,dur);
      const item = {start:timeline+textStart,end:timeline+textEnd,text:escapeSrtText(scene.caption),animation:['fade','pop','slide_up'].includes(String(tt.animation))?String(tt.animation):'none'};
      srt.push(`${srt.length+1}\n${srtTime(item.start)} --> ${srtTime(item.end)}\n${item.text}`);
      subtitleScenes.push(item);
    }
    timeline += dur;
  }
  if (!sceneFiles.length) throw new Error('Không có scene hợp lệ để render.');

  const final = path.join(outDir, 'output.mp4');
  const baseVideo = path.join(outDir, 'base-video.mp4');
  if (templateId) {
    writeStatus({status:'running',stage:'template',progress:68}, `Đang khóa ${sceneFiles.length} cảnh vào template ${templateId}.`);
    fs.mkdirSync(stagedTemplateDir, {recursive:true});
    const templateMedia = require('../services/creator-scene-join').prepare({files:sceneFiles,scenes:renderedScenes,style,dir:outDir,ff,preview:isPreview});
    const templateScenes = templateMedia.map((scenePath, index) => {
      const clipName = `scene-${String(index+1).padStart(3,'0')}.mp4`;
      const imageName = `scene-${String(index+1).padStart(3,'0')}.jpg`;
      fs.copyFileSync(scenePath, path.join(stagedTemplateDir, clipName));
      ff(['-y','-ss','0.15','-i',scenePath,'-frames:v','1','-q:v','3',path.join(stagedTemplateDir,imageName)], 60000);
      const scene = renderedScenes[index] || {};
      const role = ['hook','body','ending'].includes(scene.sceneRole) ? scene.sceneRole : (index === 0 ? 'hook' : index === sceneFiles.length - 1 ? 'ending' : 'body');
      return {
        headline: limitTemplateText(scene.caption || plan.title || `Cảnh ${index+1}`, templateLock.headlineMax?.[role] || 72),
        body: limitTemplateText(scene.reason || plan.summary || '', templateLock.bodyMax?.[role] || 165),
        mediaSrc: `video60-jobs/${jobId}/${clipName}`,
        cameraBaked: true,
        imageSrc: `video60-jobs/${jobId}/${imageName}`,
        durationFrames: Math.max(24, Math.round((Number(scene.end)-Number(scene.start))*30)),
        sceneRole: role,
        camera: {
          move: (templateLock.allowedCameraMoves || []).includes(scene.cameraMove) ? scene.cameraMove : (templateLock.cameraByRole?.[role] || fallbackCamera(scene.effect)),
          intensity: clamp(scene.cameraIntensity, 0.2, 1, 0.65),
          anchorX: clamp(scene.anchorX, 0, 1, 0.5),
          anchorY: clamp(scene.anchorY, 0, 1, 0.5),
        },
        motionMode: templateId.startsWith('news/') ? (templateLock.motionMode || 'clean') : (String(scene.motionMode || templateLock.motionMode || 'cinematic')),
        transition: (templateLock.allowedTransitions || []).includes(scene.transition) ? scene.transition : (templateLock.transitionByRole?.[role] || (index === 0 ? 'fade' : 'cut')),
      };
    });
    const propsPath = path.join(outDir, 'template-props.json');
    fs.writeFileSync(propsPath, JSON.stringify({templateId, templateContractVersion:templateContract.version, templateData, scenes:templateScenes}), 'utf8');
    writeStatus({status:'running',stage:'remotion',progress:78}, 'Remotion đang render template base. Giai đoạn này có thể mất vài phút.');
    const rendered = spawnSync(process.execPath, [TEMPLATE_RENDER_SCRIPT, propsPath, baseVideo], {cwd:TEMPLATE_ENGINE_DIR, windowsHide:true, encoding:'utf8', timeout:1800000});
    if (rendered.status !== 0 || !fs.existsSync(baseVideo)) {
      const detail = String(rendered.stderr || rendered.stdout || '').split('\n').slice(-14).join(' ').slice(0,1500);
      throw new Error(`Không dựng được template ${templateId}: ${detail || 'Remotion chưa tạo file đầu ra.'}`);
    }
  } else {
    writeStatus({status:'running',stage:'join',progress:70}, 'Đang ghép các cảnh.');
    require('../services/creator-scene-join').join({files:sceneFiles,scenes:renderedScenes,style,outPath:baseVideo,ff,preview:isPreview});
  }

  const voiceover = spec.voiceover?.path && fs.existsSync(spec.voiceover.path) ? spec.voiceover : null;
  // Preserve the complete voiceover in final renders; previews keep their requested length.
  if(voiceover&&previewSeconds===0){
    const voiceDuration=speechTiming.probeDuration(voiceover.path);
    if(!Number.isFinite(voiceDuration)||voiceDuration<=0)throw new Error('Không đọc được thời lượng giọng đọc.');
    if(voiceDuration>1800)throw new Error('Giọng đọc vượt 30 phút; hãy chia thành nhiều video.');
    if(voiceDuration>timeline+.05){
      const duration=Math.ceil(voiceDuration*30)/30;
      const extended=path.join(outDir,'extended-base.mp4');
      const args=['-y','-i',baseVideo,'-vf',`tpad=stop_mode=clone:stop_duration=${(duration-timeline+.1).toFixed(3)}`];
      if(hasAudioTrack(baseVideo))args.push('-af','apad');
      args.push('-t',duration.toFixed(3),...renderProfile.x264Args({preview:false}),...renderProfile.audioArgs({preview:false}),extended);
      ff(args,900000);fs.renameSync(extended,baseVideo);timeline=duration;
      writeStatus({voiceTailExtended:true},'Đã giữ khung hình cuối để lời đọc không bị cắt.');
    }
  }
  let captionPrecision='scene';
  if(audioSync){
    writeStatus({stage:'captions',progress:82},'Đang lấy mốc phụ đề từ âm thanh thực tế.');
    const audioSource=voiceover?voiceover.path:baseVideo;
    if(!hasAudioTrack(audioSource))throw new Error('Không có âm thanh để đồng bộ phụ đề. Chọn nguồn có lời nói hoặc tắt phụ đề.');
    const timingAudio=path.join(outDir,'caption-timing.mp3');
    try{
      ff(['-y','-i',audioSource,'-t',timeline.toFixed(3),'-vn','-ac','1','-ar','16000','-b:a','48k',timingAudio],120000);
      const transcript=await speechTiming.transcribeAudioTimed(timingAudio,{wordTimestamps:true});
      const aligned=buildCaptions(transcript,timeline);
      if(!aligned.cues.length)throw new Error('Không nhận được lời nói có mốc thời gian. Kiểm tra tiếng trong video hoặc tắt phụ đề.');
      captionPrecision=aligned.precision;
      subtitleScenes.splice(0,subtitleScenes.length,...aligned.cues);
      srt.splice(0,srt.length,...aligned.cues.map((cue,i)=>`${i+1}\n${srtTime(cue.start)} --> ${srtTime(cue.end)}\n${escapeSrtText(cue.text)}`));
      writeStatus({captionSync:captionPrecision},captionPrecision==='word'?'Đã căn phụ đề theo mốc từng từ.':'Chỉ có mốc từng câu; phụ đề không giả lập karaoke từng từ.');
    }finally{try{fs.rmSync(timingAudio,{force:true})}catch(_){}}
  }
  if(subtitleConfig.sync==='manual'&&subtitleConfig.enabled!==false){const total=(plan.scenes||[]).reduce((n,s)=>n+Math.max(.8,Number(s.end)-Number(s.start)),0);const cues=subtitleCues.normalize(subtitleConfig.cues,total);const clipped=subtitleCues.normalize(cues,timeline,{clip:true});subtitleScenes.splice(0,subtitleScenes.length,...clipped);srt.splice(0,srt.length,...clipped.map((c,i)=>`${i+1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${escapeSrtText(c.text)}`));fs.writeFileSync(path.join(outDir,'captions.srt'),srt.join('\n\n')+'\n','utf8');captionPrecision='manual';}
  const captionsEnabled = subtitleConfig.enabled !== false && subtitleScenes.length > 0;
  const subtitleMode = String(subtitleConfig.mode || 'standard');
  const animatedCaptions = subtitleScenes.some(x => x.animation && x.animation !== 'none');
  let subtitleFilter = '';
  if (captionsEnabled) {
    fs.writeFileSync(path.join(outDir,'captions.srt'),srt.join('\n\n')+'\n','utf8');
    writeStatus({status:'running',stage:'captions',progress:84}, subtitleMode === 'karaoke' ? 'Đang dựng subtitle karaoke.' : 'Đang burn subtitle theo preset.');
    if (subtitleMode === 'karaoke') {
      fs.writeFileSync(path.join(outDir,'captions.ass'), karaokeAss(subtitleScenes, ratio, subtitleConfig), 'utf8');
      subtitleFilter = 'ass=captions.ass';
    } else if (subtitleConfig.customPosition === true || animatedCaptions) {
      fs.writeFileSync(path.join(outDir,'captions.ass'), standardAss(subtitleScenes, ratio, subtitleConfig), 'utf8');
      subtitleFilter = 'ass=captions.ass';
    } else {
      subtitleFilter = `subtitles=captions.srt:force_style='${subtitleStyle(style, ratio, subtitleConfig)}'`;
    }
  }

  const voiceMode = voiceover ? String(voiceConfig.mode || 'tts') : 'source';
  if (!captionsEnabled && !voiceover) {
    if (hasAudioTrack(baseVideo)) {
      ff(['-y','-i',baseVideo,'-map','0:v:0','-map','0:a:0','-c:v','copy','-af',renderProfile.SOCIAL_LOUDNESS_FILTER,...renderProfile.audioArgs({preview:isPreview}),'-movflags','+faststart','output.mp4'],900000,outDir);
    } else {
      ff(['-y','-i',baseVideo,'-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000','-map','0:v:0','-map','1:a:0','-c:v','copy','-t',timeline.toFixed(3),...renderProfile.audioArgs({preview:isPreview}),'-shortest','-movflags','+faststart','output.mp4'],900000,outDir);
    }
  } else {
    const args = ['-y','-i',baseVideo];
    if (voiceover) args.push('-i',voiceover.path);
    const baseHasAudio = hasAudioTrack(baseVideo);
    let audioMap = '0:a?';
    if (voiceover) {
      const voiceVolume = clamp(voiceConfig.volume,0.1,2,1);
      const sourceVolume = clamp(voiceConfig.sourceVolume,0,1.5,voiceMode === 'mix' ? 0.25 : 0);
      if (voiceMode === 'mix' && hasAudioTrack(baseVideo)) {
        const autoDucking = voiceConfig.autoDucking !== false;
        if (autoDucking) {
          args.push('-filter_complex',`[0:a]volume=${sourceVolume}[src];[1:a]volume=${voiceVolume},apad,asplit=2[voice][side];[src][side]sidechaincompress=threshold=0.025:ratio=8:attack=18:release=260[duck];[duck][voice]amix=inputs=2:duration=first:dropout_transition=2,${renderProfile.SOCIAL_LOUDNESS_FILTER}[a]`);
        } else {
          args.push('-filter_complex',`[0:a]volume=${sourceVolume}[src];[1:a]volume=${voiceVolume},apad[voice];[src][voice]amix=inputs=2:duration=first:dropout_transition=2,${renderProfile.SOCIAL_LOUDNESS_FILTER}[a]`);
        }
        audioMap = '[a]';
      } else {
        args.push('-filter_complex',`[1:a]volume=${voiceVolume},apad,${renderProfile.SOCIAL_LOUDNESS_FILTER}[a]`);
        audioMap = '[a]';
      }
    } else if (baseHasAudio) {
      args.push('-af', renderProfile.SOCIAL_LOUDNESS_FILTER);
      audioMap = '0:a:0';
    } else {
      args.push('-f','lavfi','-i','anullsrc=channel_layout=stereo:sample_rate=48000');
      audioMap = '1:a:0';
    }
    if (subtitleFilter) args.push('-vf',subtitleFilter);
    args.push('-map','0:v:0','-map',audioMap,'-t',timeline.toFixed(3));
    if (subtitleFilter) args.push(...renderProfile.x264Args({preview:isPreview})); else args.push('-c:v','copy');
    args.push(...renderProfile.audioArgs({preview:isPreview}),'-movflags','+faststart','output.mp4');
    ff(args, 900000, outDir);
  }

  if(spec.music?.path&&Number(spec.music.volume)>0){if(!fs.existsSync(spec.music.path)||!hasAudioTrack(spec.music.path))throw Error('Không đọc được nhạc dự án.');const mixed=path.join(outDir,'with-music.mp4');ff(['-y','-i',final,'-stream_loop','-1','-i',spec.music.path,'-filter_complex',`[1:a]volume=${clamp(spec.music.volume,0,1,.2)}[music];[0:a][music]amix=inputs=2:duration=first:dropout_transition=0,${renderProfile.SOCIAL_LOUDNESS_FILTER}[audio]`,'-map','0:v:0','-map','[audio]','-c:v','copy',...renderProfile.audioArgs({preview:isPreview}),'-t',timeline.toFixed(3),'-movflags','+faststart',mixed],900000);fs.renameSync(mixed,final);}
  if (!fs.existsSync(final)) throw new Error('Renderer chưa tạo được output.mp4.');
  const scenePreview = spec.previewSceneIndex == null ? null : sceneQuality.windowFor(plan,Number(spec.previewSceneIndex));
  if(scenePreview){
    const clip=path.join(outDir,'selected-scene.mp4');
    ff(['-y','-i',final,'-ss',scenePreview.start.toFixed(3),'-t',scenePreview.duration.toFixed(3),'-map','0:v:0','-map','0:a?',...renderProfile.x264Args({preview:true}),...renderProfile.audioArgs({preview:true}),'-movflags','+faststart',clip],900000);
    fs.renameSync(clip,final);timeline=scenePreview.duration;
    if(captionsEnabled){const cues=subtitleScenes.map(c=>({...c,start:Math.max(0,c.start-scenePreview.start),end:Math.min(scenePreview.duration,c.end-scenePreview.start)})).filter(c=>c.end>c.start);fs.writeFileSync(path.join(outDir,'captions.srt'),cues.map((c,i)=>`${i+1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${escapeSrtText(c.text)}`).join('\n\n')+'\n','utf8');}
  }
  const stat = fs.statSync(final);
  const outputUrl = `/outputs/video60_job_${jobId}/output.mp4`;
  const outputName = `${previewSeconds > 0 || scenePreview ? 'qtb-preview' : 'qtb-creator'}-${jobId}.mp4`;
  writeStatus({status:'running',stage:'finalize',progress:97}, 'Đang hoàn tất file MP4 và metadata.');
  writeStatus({
    status:'completed', stage:'completed', progress:100, finishedAt:Date.now(), outputUrl, outputName,
    captionSync:captionsEnabled?captionPrecision:null, subtitlesUrl:captionsEnabled?`/outputs/video60_job_${jobId}/captions.srt`:null,
    duration:Number(timeline.toFixed(2)), scenes:scenePreview?1:sceneFiles.length, cacheReused, preview:previewSeconds > 0 || !!scenePreview,
    templateId:templateId || null, templateContractVersion:templateContract?.version || null, sizeBytes:stat.size,
    renderProfile:renderProfile.VERSION, resolution:`${size[0]}x${size[1]}`, quality:isPreview?'preview':'final-hq',
  }, `Hoàn tất ${sceneFiles.length} cảnh · ${timeline.toFixed(1)}s · ${(stat.size/1024/1024).toFixed(1)} MB.`, 'success');

  try { if (fs.existsSync(stagedTemplateDir)) fs.rmSync(stagedTemplateDir, {recursive:true,force:true}); } catch (_) {}
  process.exit(0);
} catch (error) {
  fail(error);
  try { const staged = path.join(TEMPLATE_PUBLIC_DIR, jobId); if (fs.existsSync(staged)) fs.rmSync(staged, {recursive:true,force:true}); } catch (_) {}
  process.exit(1);
}

})();

}
