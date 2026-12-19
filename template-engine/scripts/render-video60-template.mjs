import {bundle} from '@remotion/bundler';
import {renderMedia, renderFrames, renderStill, openBrowser, selectComposition} from '@remotion/renderer';
import {readFile, readdir, mkdtemp, rm, writeFile, link, mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveBrowserExecutable} from './browser-executable.mjs';
import {rasterizeCreator3d,renderHoldFrame} from './rasterize-creator-3d.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(scriptDir, '..');
const [propsPath, outputPath] = process.argv.slice(2);
if (!propsPath || !outputPath) throw new Error('Usage: node scripts/render-video60-template.mjs <props.json> <output.mp4>');

const inputProps = JSON.parse(await readFile(path.resolve(propsPath), 'utf8'));
const paperCut = inputProps.templateId === 'creative/paper-cut';
const imageStoryboard = inputProps.qtbImageStoryboard === true;
const creatorSkill = imageStoryboard && inputProps.qtbCreatorSkill === true;
const visualArts = creatorSkill && Boolean(inputProps.style?.visualArts);
const render3d = creatorSkill && !!inputProps.style?.scene3d;
const oldMac = process.platform === 'darwin' && Number.parseInt(os.release().split('.')[0], 10) < 24;
const useFallback = oldMac && inputProps.qtbPreviewFallback === true && inputProps.scenes?.length === 1;
const keepSourceAudio = useFallback && inputProps.scenes[0].includeMediaAudio === true;
// Audio được ghép bằng FFmpeg sau khi chụp khung, tránh gọi compositor cũ.
if(useFallback) inputProps.scenes[0].includeMediaAudio = false;
const browserExecutable = await resolveBrowserExecutable();
const serveUrl = await bundle({
  entryPoint: path.join(projectRoot, 'src', 'TemplateVideoRoot.tsx'),
  enableCaching: true,
  ...(imageStoryboard ? {outDir:path.join(path.dirname(path.resolve(propsPath)), 'bundle')} : {}),
  onProgress: () => {},
});
if (imageStoryboard) {
  inputProps.qtbHoldFrame = creatorSkill ? (inputProps.style?.motionFrames === null ? undefined : inputProps.style?.motionFrames ?? (render3d ? renderHoldFrame : 45)) : inputProps.templateId.includes('demo-scroll') ? 150 :
    inputProps.templateId.startsWith('news/') ? 45 : 24;
  const folder = path.join(serveUrl,'public','creator-storyboard');
  await mkdir(folder,{recursive:true});
  for (const [index,scene] of inputProps.scenes.entries()) {
    if (!scene.imageSrc) continue;
    const name = 'scene-'+index+(scene.imageSrc.startsWith('data:image/png;')?'.png':'.jpg');
    await writeFile(path.join(folder,name),Buffer.from(scene.imageSrc.split(',')[1],'base64'),{mode:0o600});
    scene.imageSrc = 'creator-storyboard/'+name;
  }
}
if(render3d)await rasterizeCreator3d({inputProps,serveUrl,projectRoot,browserExecutable});
const composition = await selectComposition({serveUrl, id: paperCut ? 'PaperCut' : creatorSkill ? 'CreatorSkill' : 'TemplateVideo', inputProps, browserExecutable, timeoutInMilliseconds: 90000, logLevel: 'error'});
if (paperCut || imageStoryboard) {
  const dir = await mkdtemp(path.join(path.dirname(path.resolve(outputPath)), 'creator-frames-'));
  try {
    const outputFrames = inputProps.scenes.reduce((total,scene)=>total+scene.durationFrames,0);
    const digits = String(outputFrames - 1).length;
    const imageFormat = 'jpeg';
    const filename = frame => path.join(dir,`frame-${String(frame).padStart(digits,'0')}.${imageFormat}`);
    const frames = [];
    const held = [];
    let start = 0;
    for(const scene of inputProps.scenes) {
      // Reuse the last animated frame for the remainder of a scene at the same FPS.
      const hold = Math.min(scene.durationFrames - 1,paperCut ? composition.fps * 10 : (inputProps.qtbHoldFrame??Infinity));
      for(let n=0;n<=hold;n++)frames.push(start+n);
      if(hold+1<scene.durationFrames)held.push({from:start+hold,to:start+scene.durationFrames});
      start += scene.durationFrames;
    }
    await renderFrames({
      composition, serveUrl, inputProps, browserExecutable, outputDir:null, frames,
      imageFormat, jpegQuality:visualArts?93:90, muted:true, concurrency:visualArts?3:4, timeoutInMilliseconds:90000, logLevel:'error',
      ...(visualArts?{scale:1.5}:imageStoryboard&&!creatorSkill?{scale:2/3}:{}),
      onStart:()=>{},
      onFrameBuffer:(buffer, frame)=>writeFile(filename(frame),buffer),
      onFrameUpdate:count=>{
        const floor = render3d ? 28 : 8;
        if (count % 12 === 0) console.log(JSON.stringify({progress:Math.min(94,floor+Math.floor(count*(94-floor)/frames.length))}));
      },
    });
    for(const {from,to} of held){
      for(let frame=from+1;frame<to;frame++)await link(filename(from),filename(frame));
    }
    if((await readdir(dir)).length!==outputFrames)throw Error('Thiếu khung hình video.');
    const args=['-y','-loglevel','error','-framerate',String(composition.fps),'-start_number','0',
      '-i',path.join(dir,`frame-%0${digits}d.${imageFormat}`),'-an',
      '-frames:v',String(outputFrames),'-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p',
      '-movflags','+faststart',path.resolve(outputPath)];
    await new Promise((resolve,reject)=>{
      const encoder=spawn(process.env.FFMPEG_PATH||'ffmpeg',args,{stdio:['ignore','ignore','pipe']});
      let message='';encoder.stderr.on('data',bytes=>{message=(message+bytes).slice(-1000)});
      encoder.once('error',reject);encoder.once('close',code=>code===0?resolve():reject(Error('FFmpeg không xuất được video. '+message)));
    });
  } finally {await rm(dir,{recursive:true,force:true});}
  process.exit(0);
}
// macOS trước 15 không chạy được compositor mới. Bản thử 1 cảnh có thể chụp từng khung và ghép bằng FFmpeg của máy.
if (useFallback && composition.durationInFrames <= 450) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qtb-tramai-frames-'));
  let browser;
  try {
    browser = await openBrowser('chrome', {browserExecutable, logLevel: 'error'});
    for (let frame = 0; frame < composition.durationInFrames; frame++) {
      await renderStill({composition, serveUrl, inputProps, frame, output:path.join(dir, `frame-${String(frame).padStart(5,'0')}.jpg`), imageFormat:'jpeg', jpegQuality:85, puppeteerInstance:browser, browserExecutable, logLevel:'error'});
    }
    const scene=inputProps.scenes[0];
    const args=['-y','-loglevel','error','-framerate',String(composition.fps),'-i',path.join(dir,'frame-%05d.jpg')];
    if (keepSourceAudio) {
      const publicRoot=path.resolve(projectRoot,'public');
      const audioPath=path.resolve(publicRoot,String(scene.mediaSrc||''));
      if (!audioPath.startsWith(publicRoot+path.sep)) throw new Error('Nguồn âm thanh không hợp lệ.');
      args.push('-i',audioPath,'-map','0:v:0','-map','1:a:0?','-c:a','aac','-shortest');
    } else args.push('-an');
    args.push('-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart',path.resolve(outputPath));
    await new Promise((resolve,reject)=>{const child=spawn(process.env.FFMPEG_PATH||'ffmpeg',args,{stdio:['ignore','ignore','pipe']});let error='';child.stderr.on('data',d=>{error=(error+String(d)).slice(-3000)});child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error('FFmpeg không ghép được bản thử: '+error)))});
  } finally {try {if(browser)await browser.close({silent:true});} finally {await rm(dir,{recursive:true,force:true});}}
} else {
  await renderMedia({
    composition, serveUrl, codec:'h264', outputLocation:path.resolve(outputPath), inputProps, browserExecutable,
    concurrency:Math.max(1,Math.min(4,Number.parseInt(process.env.QTB_REMOTION_CONCURRENCY||'2',10)||2)),
    timeoutInMilliseconds:90000, overwrite:true, enforceAudioTrack:true, logLevel:'error',
  });
}
