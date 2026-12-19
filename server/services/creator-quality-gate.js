'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { DATA_ROOT, OUTPUTS_DIR } = require('../storage');
const renderProfile = require('./creator-render-profile');
const outputDirector = require('./output-director');

const FFMPEG = String(process.env.FFMPEG_PATH || 'ffmpeg').trim();
const FFPROBE = String(process.env.FFPROBE_PATH || 'ffprobe').trim();
const JOB_ROOT = path.join(DATA_ROOT, 'creator-render-jobs');

function safeJobId(value) {
  const clean = String(value || '').trim();
  return /^[a-f0-9]{20}$/i.test(clean) ? clean : '';
}
function clamp(n, min, max, fallback) {
  n = Number(n);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}
function readJson(file, fallback = null) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; }
}
function atomicJsonWrite(file, value) {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}
function run(bin, args, timeout = 120000) {
  const r = spawnSync(bin, args, {windowsHide:true, encoding:'utf8', timeout, maxBuffer:8 * 1024 * 1024});
  return {ok:r.status === 0, status:r.status, stdout:String(r.stdout || ''), stderr:String(r.stderr || ''), error:r.error || null};
}
function frac(value) {
  const s = String(value || '0/1');
  const [a,b] = s.split('/').map(Number);
  return b ? a/b : Number(s) || 0;
}
function expectedSize(ratio, preview = false) { return renderProfile.ratioSize(ratio, preview); }
function targetAspect(ratio){ return ratio==='16:9'?16/9:ratio==='1:1'?1:ratio==='4:5'?4/5:9/16; }
function sceneTimeline(spec) {
  const rows = [];
  let cursor = 0;
  const scenes = Array.isArray(spec?.plan?.scenes) ? spec.plan.scenes.slice(0,18) : [];
  for (let i=0;i<scenes.length;i+=1) {
    const s = scenes[i] || {};
    const rawDuration = Number(s.end) - Number(s.start);
    const validTiming = s.start != null && s.end != null &&
      Number.isFinite(Number(s.start)) && Number(s.start) >= 0 &&
      Number.isFinite(rawDuration) && rawDuration > 0;
    const duration = validTiming ? Math.max(0.8, rawDuration) : 0.8;
    rows.push({index:i,start:cursor,end:cursor+duration,duration,validTiming,scene:s});
    cursor += duration;
  }
  return rows;
}
function intervalSceneIndexes(intervals, timeline) {
  const out = new Set();
  for (const it of intervals) {
    const a = Number(it.start || 0), b = Number(it.end ?? it.start ?? 0);
    for (const row of timeline) if (Math.max(a,row.start) < Math.min(b,row.end)) out.add(row.index);
  }
  return [...out].sort((a,b)=>a-b);
}
function parseIntervals(text, prefix) {
  const rows = [];
  const re = prefix === 'black'
    ? /black_start:([0-9.]+)\s+black_end:([0-9.]+)\s+black_duration:([0-9.]+)/g
    : /silence_start:\s*([0-9.]+)[\s\S]*?silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/g;
  let m;
  while ((m = re.exec(text))) rows.push({start:Number(m[1]), end:Number(m[2]), duration:Number(m[3])});
  return rows.filter(x=>Number.isFinite(x.start)&&Number.isFinite(x.end)&&Number.isFinite(x.duration));
}
function parseFreeze(text, videoDuration) {
  const intervals = [];
  let start = null;
  for (const match of text.matchAll(/freeze_(start|end):\s*([0-9.]+)/g)) {
    const time = Number(match[2]);
    if (match[1] === 'start') start = time;
    else if (start !== null) {
      const end = Math.min(time, videoDuration);
      if (end > start) intervals.push({start,end,duration:end-start});
      start = null;
    }
  }
  // FFmpeg emits no freeze_end when the final frame remains frozen through EOF.
  if (start !== null && videoDuration > start) {
    intervals.push({start,end:videoDuration,duration:videoDuration-start});
  }
  return intervals;
}
function addIssue(list, severity, code, title, detail, extra = {}) {
  list.push({severity,code,title,detail,...extra});
}
function analyzePlan(spec, probe, issues) {
  const timeline = sceneTimeline(spec);
  const ratio = spec?.ratio || '9:16';
  const lineCap = ratio === '16:9' ? 48 : ratio === '1:1' ? 34 : ratio === '4:5' ? 32 : 28;
  const maxCaption = lineCap * 3;
  const assetList = Array.isArray(spec?.assets) ? spec.assets : [];
  const assets = new Map(assetList.filter(x=>x?.id).map(x=>[String(x.id),x]));
  const uploadAssets = assetList.filter(x=>Number.isInteger(x?.uploadIndex)).sort((a,b)=>a.uploadIndex-b.uploadIndex);
  const sceneIssues = [];
  for (const row of timeline) {
    const s = row.scene || {};
    const caption = String(s.caption || '').replace(/\s+/g,' ').trim();
    const cps = caption.length / Math.max(0.8,row.duration);
    const expectedAsset = Boolean(s.assetId || s.useMedia || s.assetQuery);
    const asset = s.assetId ? assets.get(String(s.assetId)) :
      s.useMedia && Number.isInteger(s.assetIndex) && s.assetIndex >= 0 ? uploadAssets[s.assetIndex] : null;
    const hasAsset = Boolean(asset && typeof asset.path === 'string' && asset.path.trim());
    const local = [];
    if (!row.validTiming) addIssue(local,'fail','scene_timing_invalid',`Cảnh ${row.index+1} có thời gian không hợp lệ`,'Thời điểm bắt đầu phải từ 0 và kết thúc phải lớn hơn bắt đầu.',{sceneIndex:row.index});
    else if (row.duration < 0.85) addIssue(local,'fail','scene_too_short',`Cảnh ${row.index+1} quá ngắn`,`${row.duration.toFixed(2)}s; nên tối thiểu khoảng 0.85s.`,{sceneIndex:row.index});
    else if (row.duration > 15) addIssue(local,'warn','scene_too_long',`Cảnh ${row.index+1} khá dài`,`${row.duration.toFixed(1)}s có thể làm nhịp video chậm.`,{sceneIndex:row.index});
    if (caption.length > maxCaption) addIssue(local,'fail','caption_overflow_risk',`Caption cảnh ${row.index+1} có nguy cơ tràn`,`${caption.length} ký tự vượt ngưỡng an toàn khoảng ${maxCaption} ký tự cho ${ratio}.`,{sceneIndex:row.index});
    else if (cps > 26) addIssue(local,'fail','caption_too_fast',`Caption cảnh ${row.index+1} đọc quá nhanh`,`${cps.toFixed(1)} ký tự/giây.`,{sceneIndex:row.index});
    else if (cps > 20) addIssue(local,'warn','caption_fast',`Caption cảnh ${row.index+1} hơi nhanh`,`${cps.toFixed(1)} ký tự/giây.`,{sceneIndex:row.index});
    if (expectedAsset && !hasAsset) addIssue(local,'warn','asset_missing',`Cảnh ${row.index+1} chưa có visual đã yêu cầu`,`Scene có yêu cầu B-roll/media nhưng asset không còn trong render spec.`,{sceneIndex:row.index});
    if (local.length) sceneIssues.push({sceneIndex:row.index,issues:local});
    issues.push(...local);
  }
  const planQuality = outputDirector.evaluatePlanQuality(timeline.map(row=>row.scene), {templateId:String(spec?.templateId || spec?.plan?.templateId || ''), pace:String(spec?.creatorOptions?.pace || spec?.pace || 'medium')});
  for (const issue of planQuality.issues) addIssue(issues, issue.severity, issue.code, issue.title, issue.detail, issue.sceneIndex == null ? {} : {sceneIndex:issue.sceneIndex});
  for (const issue of planQuality.issues) if (Number.isInteger(issue.sceneIndex)) {
    let row = sceneIssues.find(x=>x.sceneIndex===issue.sceneIndex);
    const normalized = {severity:issue.severity,code:issue.code,title:issue.title,detail:issue.detail,sceneIndex:issue.sceneIndex};
    if (row) row.issues.push(normalized); else sceneIssues.push({sceneIndex:issue.sceneIndex,issues:[normalized]});
  }
  const target = targetAspect(ratio);
  for (const row of timeline) {
    const s=row.scene||{};
    const asset=s.assetId?assets.get(String(s.assetId)):(s.useMedia&&Number.isInteger(s.assetIndex)&&s.assetIndex>=0?uploadAssets[s.assetIndex]:null);
    const w=Number(asset?.width||0),h=Number(asset?.height||0);
    if(w>0&&h>0){
      const delta=Math.abs(Math.log((w/h)/target));
      const fit=String(s?.assetTransform?.fit||s?.assetFit||'fill');
      if(delta>.78&&fit!=='fit') addIssue(issues,'warn','broll_crop_risk',`Cảnh ${row.index+1} có nguy cơ crop mạnh`,`Asset ${w}×${h} lệch nhiều so với ${ratio}; nên dùng fit-safe hoặc đổi asset.`,{sceneIndex:row.index});
      if(Math.min(w,h)<480) addIssue(issues,'warn','broll_low_resolution',`Cảnh ${row.index+1} dùng B-roll độ phân giải thấp`,`Nguồn ${w}×${h} có thể mềm khi xuất HQ.`,{sceneIndex:row.index});
    }
  }
  const subtitleCfg=spec?.creatorSuite?.subtitles||{};
  if(subtitleCfg.enabled!==false && subtitleCfg.customPosition!==true){
    const anchors=timeline.map(x=>Number(x.scene?.anchorY)).filter(Number.isFinite);
    const low=anchors.filter(y=>y>=.62).length;
    if(String(subtitleCfg.position||'bottom')==='bottom' && anchors.length && low/anchors.length>=.42) addIssue(issues,'warn','subtitle_subject_overlap_risk','Subtitle có thể che chủ thể','Nhiều cảnh đặt chủ thể thấp trong khung nhưng subtitle vẫn ở bottom; dùng Auto/Top để an toàn hơn.');
  }
  const expectedDuration = timeline.reduce((n,x)=>n+x.duration,0);
  const actualDuration = Number(probe?.format?.duration || 0);
  if (expectedDuration && actualDuration && Math.abs(expectedDuration-actualDuration) > Math.max(0.8,expectedDuration*0.035)) {
    addIssue(issues,'warn','duration_mismatch','Thời lượng output lệch storyboard',`Storyboard khoảng ${expectedDuration.toFixed(2)}s, output ${actualDuration.toFixed(2)}s.`);
  }
  return {timeline,sceneIssues,expectedDuration,planQuality};
}
function probeMedia(file) {
  const r = run(FFPROBE,['-v','error','-show_streams','-show_format','-of','json',file],30000);
  if (!r.ok) throw new Error(`FFprobe thất bại: ${r.stderr.slice(-600) || r.error?.message || 'unknown error'}`);
  try { return JSON.parse(r.stdout); } catch (_) { throw new Error('Không parse được metadata FFprobe.'); }
}
function analyzeVisual(file, duration) {
  const r = run(FFMPEG,['-hide_banner','-nostats','-xerror','-i',file,'-map','0:v:0','-vf','blackdetect=d=0.40:pic_th=0.98:pix_th=0.10,freezedetect=n=-50dB:d=2.5','-an','-f','null','-'],180000);
  const text = `${r.stdout}\n${r.stderr}`;
  return {black:parseIntervals(text,'black'),freeze:parseFreeze(text,duration),ok:r.ok};
}
function analyzeAudio(file, hasAudio) {
  if (!hasAudio) return {silence:[],meanVolume:null,maxVolume:null,ok:true};
  const r = run(FFMPEG,['-hide_banner','-nostats','-xerror','-i',file,'-map','0:a:0','-af','silencedetect=noise=-48dB:d=0.60,volumedetect','-vn','-f','null','-'],180000);
  const text = `${r.stdout}\n${r.stderr}`;
  const mean = text.match(/mean_volume:\s*(-?[0-9.]+)\s*dB/i);
  const max = text.match(/max_volume:\s*(-?[0-9.]+)\s*dB/i);
  return {silence:parseIntervals(text,'silence'),meanVolume:mean?Number(mean[1]):null,maxVolume:max?Number(max[1]):null,ok:r.ok};
}
function analyzeLoudness(file, hasAudio) {
  if (!hasAudio) return {integrated:null,lra:null,truePeak:null,ok:true};
  const r=run(FFMPEG,['-hide_banner','-nostats','-i',file,'-map','0:a:0','-af','ebur128=peak=true','-vn','-f','null','-'],180000);
  const text=`${r.stdout}\n${r.stderr}`;
  const last=(re)=>{const rows=[...text.matchAll(re)];return rows.length?Number(rows[rows.length-1][1]):null;};
  return {integrated:last(/\bI:\s*(-?[0-9.]+)\s*LUFS/g),lra:last(/\bLRA:\s*([0-9.]+)\s*LU/g),truePeak:last(/\bPeak:\s*(-?[0-9.]+)\s*dBFS/g),ok:r.ok};
}
function outputFileFor(jobId, status) {
  const candidates = [];
  if (status?.outputUrl && /^\/outputs\//.test(status.outputUrl)) candidates.push(path.join(OUTPUTS_DIR,status.outputUrl.replace(/^\/outputs\//,'')));
  candidates.push(path.join(OUTPUTS_DIR,`video60_job_${jobId}`,'output.mp4'));
  return candidates.find(x=>fs.existsSync(x)) || candidates[0];
}
function qualityReportPath(jobId) { return path.join(JOB_ROOT,jobId,'quality-report.json'); }
function statusPath(jobId) { return path.join(JOB_ROOT,jobId,'status.json'); }
function specPath(jobId) { return path.join(JOB_ROOT,jobId,'spec.json'); }
function patchStatus(jobId, patch) {
  const file = statusPath(jobId); const cur = readJson(file,{id:jobId});
  atomicJsonWrite(file,{...cur,...patch,id:jobId,updatedAt:Date.now()});
}
function runJob(jobId, options = {}) {
  const id = safeJobId(jobId); if (!id) throw new Error('Job ID không hợp lệ.');
  const status = readJson(statusPath(id)); const spec = readJson(specPath(id));
  if (!status || !spec) throw new Error('Không tìm thấy status/spec của render job.');
  const file = outputFileFor(id,status);
  if (!fs.existsSync(file)) throw new Error('Không tìm thấy output.mp4 để chạy Quality Gate.');
  patchStatus(id,{qualityGate:{status:'running',startedAt:Date.now(),score:null,verdict:null}});
  const startedAt = Date.now();
  const issues = [];
  let probe;
  try { probe = probeMedia(file); }
  catch (e) {
    addIssue(issues,'fail','probe_failed','Không đọc được video output',e.message);
    const report={version:'6.40',jobId:id,status:'fail',verdict:'FAIL',score:0,createdAt:Date.now(),durationMs:Date.now()-startedAt,issues,repairableSceneIndexes:[],metrics:{}};
    atomicJsonWrite(qualityReportPath(id),report); patchStatus(id,{qualityGate:{status:'completed',score:0,verdict:'FAIL',reportAt:report.createdAt,issueCount:issues.length}}); return report;
  }
  const video = (probe.streams||[]).find(x=>x.codec_type==='video');
  const audio = (probe.streams||[]).find(x=>x.codec_type==='audio');
  const rawDuration = Number(probe.format?.duration || video?.duration || 0);
  const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
  if (!duration) addIssue(issues,'fail','duration_invalid','Không xác định được thời lượng video','Output phải có thời lượng hữu hạn và lớn hơn 0.');
  if (!video) addIssue(issues,'fail','video_stream_missing','Không có video stream','Output không chứa video stream.');
  else {
    if (!['h264','hevc','vp9','av1'].includes(String(video.codec_name||''))) addIssue(issues,'warn','video_codec_unusual','Codec video không phổ biến',`Codec: ${video.codec_name||'unknown'}.`);
    if (String(video.pix_fmt||'') && !['yuv420p','yuv420p10le'].includes(String(video.pix_fmt))) addIssue(issues,'warn','pixel_format','Pixel format có thể kém tương thích',`Pixel format: ${video.pix_fmt}.`);
    const fps = frac(video.avg_frame_rate || video.r_frame_rate);
    if (fps && (fps < 23 || fps > 61)) addIssue(issues,'warn','fps_unusual','FPS bất thường',`${fps.toFixed(2)} fps.`);
    const [ew,eh]=expectedSize(spec.ratio||'9:16', Boolean(spec.previewSeconds>0 || spec.previewSceneIndex!=null));
    if (Number(video.width)!==ew || Number(video.height)!==eh) addIssue(issues,'warn','resolution_mismatch','Độ phân giải khác preset',`Output ${video.width}×${video.height}; preset ${(spec.ratio||'9:16')} dự kiến ${ew}×${eh}.`);
  }
  if (!audio) addIssue(issues,'fail','audio_stream_missing','Không có audio stream','Video output không chứa audio.');
  const planAnalysis = analyzePlan(spec,probe,issues);
  const visual = analyzeVisual(file, duration);
  const audioMetrics = analyzeAudio(file,Boolean(audio));
  const loudness = analyzeLoudness(file,Boolean(audio));
  if (!visual.ok) addIssue(issues,'fail','visual_analysis_failed','Chưa kiểm tra được hình ảnh','FFmpeg không hoàn tất kiểm tra hình ảnh. Kiểm tra FFmpeg và file video rồi chạy lại.');
  if (!audioMetrics.ok) addIssue(issues,'fail','audio_analysis_failed','Chưa kiểm tra được âm thanh','FFmpeg không hoàn tất kiểm tra âm thanh. Kiểm tra FFmpeg và file video rồi chạy lại.');
  const blackTotal = visual.black.reduce((n,x)=>n+x.duration,0);
  const silenceTotal = audioMetrics.silence.reduce((n,x)=>n+x.duration,0);
  const blackRatio = duration ? blackTotal/duration : 0;
  const silenceRatio = duration ? silenceTotal/duration : 0;
  if (blackRatio > 0.12 || visual.black.some(x=>x.duration>2.2)) addIssue(issues,'fail','black_frames','Có đoạn hình đen dài',`${blackTotal.toFixed(2)}s hình đen (${(blackRatio*100).toFixed(1)}%).`);
  else if (blackRatio > 0.025 || visual.black.some(x=>x.duration>0.8)) addIssue(issues,'warn','black_frames','Phát hiện đoạn hình đen',`${blackTotal.toFixed(2)}s hình đen.`);
  if (audio && (silenceRatio > 0.35 || audioMetrics.silence.some(x=>x.duration>4.5))) addIssue(issues,'fail','audio_silence','Audio có khoảng im lặng dài',`${silenceTotal.toFixed(2)}s im lặng (${(silenceRatio*100).toFixed(1)}%).`);
  else if (audio && (silenceRatio > 0.12 || audioMetrics.silence.some(x=>x.duration>2.0))) addIssue(issues,'warn','audio_silence','Audio có khoảng im lặng',`${silenceTotal.toFixed(2)}s im lặng.`);
  if (audioMetrics.maxVolume != null && audioMetrics.maxVolume > -0.15) addIssue(issues,'warn','audio_peak_hot','Audio gần clipping',`Peak ${audioMetrics.maxVolume.toFixed(2)} dB.`);
  if (audioMetrics.meanVolume != null && audioMetrics.meanVolume < -34) addIssue(issues,'warn','audio_too_quiet','Âm lượng trung bình khá nhỏ',`Mean ${audioMetrics.meanVolume.toFixed(1)} dB.`);
  if (loudness.ok && loudness.integrated != null && (loudness.integrated < -18.5 || loudness.integrated > -13.5)) addIssue(issues,'warn','loudness_target','Loudness lệch vùng social',`Integrated ${loudness.integrated.toFixed(1)} LUFS; mục tiêu khoảng -16 LUFS.`);
  if (loudness.ok && loudness.truePeak != null && loudness.truePeak > -1.0) addIssue(issues,'warn','true_peak_hot','True peak hơi cao',`True peak ${loudness.truePeak.toFixed(1)} dBFS.`);
  if (loudness.ok && loudness.lra != null && loudness.lra > 16) addIssue(issues,'warn','audio_dynamic_range','Độ động âm thanh hơi rộng',`LRA ${loudness.lra.toFixed(1)} LU; có thể nghe không đều trên điện thoại.`);

  const hasImageAsset=(Array.isArray(spec.assets)?spec.assets:[]).some(x=>String(x?.mime||'').startsWith('image/'));
  const freezeTotal=visual.freeze.reduce((n,x)=>n+x.duration,0);
  if (!hasImageAsset && duration && freezeTotal/duration > 0.35) addIssue(issues,'warn','freeze_long','Khung hình đứng lâu',`${freezeTotal.toFixed(2)}s được nhận diện gần như đứng hình.`);
  const blackScenes = intervalSceneIndexes(visual.black.filter(x=>x.duration>0.8),planAnalysis.timeline);
  const sceneFailIndexes = [...new Set(issues.filter(x=>x.severity==='fail'&&Number.isInteger(x.sceneIndex)).map(x=>x.sceneIndex))];
  const repairableSceneIndexes = [...new Set([...blackScenes,...sceneFailIndexes])].sort((a,b)=>a-b);
  const failCount = issues.filter(x=>x.severity==='fail').length;
  const warnCount = issues.filter(x=>x.severity==='warn').length;
  const score = Math.max(0,Math.min(100,100-failCount*24-warnCount*7));
  const verdict = failCount ? 'FAIL' : warnCount ? 'WARNING' : 'PASS';
  const report = {
    version:'6.50', jobId:id, status:verdict.toLowerCase(), verdict, score, createdAt:Date.now(), durationMs:Date.now()-startedAt,
    output:{fileName:path.basename(file),sizeBytes:fs.statSync(file).size,duration,width:video?.width||null,height:video?.height||null,fps:video?frac(video.avg_frame_rate||video.r_frame_rate):null,videoCodec:video?.codec_name||null,audioCodec:audio?.codec_name||null,pixelFormat:video?.pix_fmt||null},
    metrics:{blackSeconds:blackTotal,blackRatio,silenceSeconds:silenceTotal,silenceRatio,meanVolumeDb:audioMetrics.meanVolume,maxVolumeDb:audioMetrics.maxVolume,integratedLufs:loudness.integrated,lraLu:loudness.lra,truePeakDbfs:loudness.truePeak,freezeSeconds:freezeTotal,expectedDuration:planAnalysis.expectedDuration,strongCameraCount:planAnalysis.planQuality?.strongCameraCount||0,stylizedTransitionCount:planAnalysis.planQuality?.stylizedTransitionCount||0},
    analysis:{visual:visual.ok?'completed':'failed',audio:!audio?'missing':audioMetrics.ok?'completed':'failed',loudness:!audio?'missing':loudness.ok?'completed':'failed'},
    issues, sceneIssues:planAnalysis.sceneIssues, repairableSceneIndexes,
    recommendation: !visual.ok || !audioMetrics.ok ? 'Kiểm tra chưa hoàn tất. Kiểm tra FFmpeg và file video rồi chạy lại Quality Gate.' : verdict==='PASS'?'Output đạt Quality Gate.':repairableSceneIndexes.length?'Có thể rerender các scene nghi lỗi với cache bypass; các lỗi nội dung/subtitle vẫn nên sửa trong Timeline.':'Mở Timeline/Voice & Subtitle để sửa các blocker trước khi render lại.'
  };
  atomicJsonWrite(qualityReportPath(id),report);
  patchStatus(id,{qualityGate:{status:'completed',score,verdict,reportAt:report.createdAt,issueCount:issues.length,failCount,warnCount,repairableSceneIndexes}});
  return report;
}
function readReport(jobId) {
  const id=safeJobId(jobId); if(!id)return null;
  return readJson(qualityReportPath(id));
}
module.exports={runJob,readReport,qualityReportPath,safeJobId,expectedSize};
