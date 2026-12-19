'use strict';
const fs=require('fs');
const sourceFraming=require('./source-framing');
const renderProfile=require('./creator-render-profile');
const sceneQuality=require('../../public/js/qtb-scene-quality');
const camera=require('../../public/js/qtb-camera-motion');
const clamp=(n,a,b,d)=>Number.isFinite(Number(n))?Math.max(a,Math.min(b,Number(n))):d;
function visualGradeFilter(scene) {
  const grade = String(scene?.visualConsistency?.grade || '').toLowerCase();
  const map = {
    qtb: 'eq=contrast=1.08:saturation=1.13:brightness=-0.005,colorbalance=bs=.025:rs=.012',
    warm: 'eq=contrast=1.03:saturation=1.08:brightness=0.01,colorbalance=rs=.035:bs=-.02',
    cool: 'eq=contrast=1.04:saturation=1.04,colorbalance=bs=.035:rs=-.015',
    vintage: 'eq=contrast=.98:saturation=.82:brightness=.015,colorbalance=rs=.035:gs=.012:bs=-.035',
    clean: 'eq=contrast=1.02:saturation=1.02:brightness=0.00',
    dramatic: 'eq=contrast=1.14:saturation=.90:brightness=-.025'
  };
  return map[grade] || '';
}
function sceneVisualFilter(scene,w,h,style={},duration=1){
 const framing=sourceFraming.build(scene,w,h);
 let filter='setpts=PTS-STARTPTS,fps=30,'+framing.filter;
 const motion=camera.forScene(scene,false);
 if(motion)filter+=','+camera.filter(motion,w,h,duration);
 const grade=visualGradeFilter(scene);if(grade)filter+=','+grade;
 return filter;
}
function sceneAudioFilter(scene, duration) {
  const mix = scene?.audioMix && typeof scene.audioMix === 'object' ? scene.audioMix : {};
  const volume = mix.muted === true ? 0 : clamp(mix.volume, 0, 2, 1);
  const fadeIn = clamp(mix.fadeIn, 0, Math.max(0, duration/2), 0);
  const fadeOut = clamp(mix.fadeOut, 0, Math.max(0, duration/2), 0);
  const parts = [`volume=${volume.toFixed(3)}`];
  if (fadeIn > 0.001) parts.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  if (fadeOut > 0.001) parts.push(`afade=t=out:st=${Math.max(0,duration-fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`);
  return parts.join(',');
}
function sceneBrollWindow(scene, duration) {
  const cfg = scene?.brollTiming && typeof scene.brollTiming === 'object' ? scene.brollTiming : {};
  const start = clamp(cfg.start, 0, Math.max(0,duration-.1), 0);
  const end = clamp(cfg.end, start+.1, duration, duration);
  return {start,end,sourceOffset:clamp(cfg.sourceOffset,0,3600,0)};
}
function makeScene({sourcePath, asset, scene, outPath, size, style, preview = false,ff,hasAudioTrack}) {
  const [w,h] = size;
  const dur = Math.max(0.8, Number(scene.end)-Number(scene.start));
  const visual = sceneVisualFilter(scene,w,h,style,dur);
  const assetVisual = assetVisualFilter(scene, w, h, style, dur);
  const sourceHasAudio = hasAudioTrack(sourcePath);
  const audioFilter = sourceHasAudio ? sceneAudioFilter(scene,dur) : '';
  if (asset && fs.existsSync(asset.path)) {
    const isImage = String(asset.mime || '').startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(asset.path);
    const bw = sceneBrollWindow(scene,dur), brDur = Math.max(.1,bw.end-bw.start), full = bw.start <= .01 && bw.end >= dur-.01;
    const args = ['-y','-ss',Number(scene.start).toFixed(3),'-t',dur.toFixed(3),'-i',sourcePath];
    if (isImage) args.push('-loop','1','-i',asset.path);
    else args.push('-stream_loop','-1','-ss',bw.sourceOffset.toFixed(3),'-i',asset.path);
    let videoGraph;
    if (full) videoGraph = `[1:v]${assetVisual},trim=duration=${dur.toFixed(3)},setpts=PTS-STARTPTS[v]`;
    else videoGraph = `[0:v]${visual},setpts=PTS-STARTPTS[base];[1:v]${assetVisual},trim=duration=${brDur.toFixed(3)},setpts=PTS-STARTPTS+${bw.start.toFixed(3)}/TB[br];[base][br]overlay=0:0:eof_action=pass:shortest=0:enable='between(t,${bw.start.toFixed(3)},${bw.end.toFixed(3)})'[v]`;
    const graph = audioFilter ? `${videoGraph};[0:a]${audioFilter}[a]` : videoGraph;
    args.push('-filter_complex',graph,'-map','[v]','-map',audioFilter?'[a]':'0:a?','-t',dur.toFixed(3),...renderProfile.x264Args({preview}),...renderProfile.audioArgs({preview}),'-movflags','+faststart',outPath);
    ff(args, Math.max(180000, dur*12000));
  } else {
    const args=['-y','-ss',Number(scene.start).toFixed(3),'-t',dur.toFixed(3),'-i',sourcePath,'-vf',visual,'-map','0:v:0','-map','0:a?'];
    if(audioFilter)args.push('-af',audioFilter);
    args.push('-t',dur.toFixed(3),...renderProfile.x264Args({preview}),...renderProfile.audioArgs({preview}),'-movflags','+faststart',outPath);
    ff(args, Math.max(180000,dur*12000));
  }
}
function assetVisualFilter(scene, w, h, style = {}, duration = 1) {
  const t = scene?.assetTransform && typeof scene.assetTransform === 'object' ? scene.assetTransform : {};
  const fit = ['fit','fill'].includes(String(t.fit || scene?.assetFit || 'fill')) ? String(t.fit || scene.assetFit || 'fill') : 'fill';
  const zoom = clamp(t.zoom, 0.8, 1.6, 1);
  const ax = clamp(t.anchorX ?? scene?.anchorX, 0, 1, 0.5);
  const ay = clamp(t.anchorY ?? scene?.anchorY, 0, 1, 0.5);
  let filter;
  if (fit === 'fit') {
    const tw = Math.max(2, Math.round(w * zoom)), th = Math.max(2, Math.round(h * zoom));
    filter = `scale=${tw}:${th}:force_original_aspect_ratio=decrease,crop='min(iw,${w})':'min(ih,${h})':(iw-ow)*${ax.toFixed(3)}:(ih-oh)*${ay.toFixed(3)},pad=${w}:${h}:(ow-iw)*${ax.toFixed(3)}:(oh-ih)*${ay.toFixed(3)}:color=black,setsar=1`;
  } else {
    const tw = Math.max(w, Math.round(w * zoom)), th = Math.max(h, Math.round(h * zoom));
    filter = `scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${w}:${h}:(iw-${w})*${ax.toFixed(3)}:(ih-${h})*${ay.toFixed(3)},setsar=1`;
  }
  filter='setpts=PTS-STARTPTS,fps=30,'+filter;
  const motion=camera.forScene(scene,true);if(motion)filter+=','+camera.filter(motion,w,h,duration);
  const grade=visualGradeFilter(scene);if(grade)filter+=','+grade;
  return filter;
}

module.exports={sceneVisualFilter,assetVisualFilter,makeScene,sceneAudioFilter,sceneBrollWindow,visualGradeFilter};
