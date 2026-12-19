import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {chromium} from 'playwright';
import {resolveBrowserExecutable} from './browser-executable.mjs';
import {FPS} from '../src/creator-25d/timing.js';
import {actionSeconds, captionPages, planShots, sampleShot} from '../src/creator-25d/timeline.js';
import {preparePerformance, samplePerformance} from '../src/creator-25d/performance.js';
import {auditCreatorFrames} from './creator-25d-frame-audit.mjs';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Cần đường dẫn storyboard và MP4.');
const props = JSON.parse(await readFile(input,'utf8'));
const {fps,orientation,scenes,character} = props;
const [width,height] = orientation==='16:9' ? [960,540] : [540,960];
const total = scenes.reduce((n,scene)=>n+scene.durationFrames,0);
if (fps!==FPS || !total || total>5400 || scenes.some(scene=>
  !Object.hasOwn(actionSeconds,scene.action)||!Number.isInteger(scene.durationFrames)||scene.durationFrames<24
)) throw Error('Storyboard hoạt hình 2.5D không hợp lệ.');
const plannedScenes = scenes.map(scene=>{
  const performance = preparePerformance(scene.text,scene.dialogue);
  return {...scene,performance,shots:planShots(scene.action,scene.durationFrames,fps,performance?.cues),pages:captionPages(scene.text)};
});
const cuts = new Set();
let offset = 0;
for (const scene of plannedScenes) {
  cuts.add(offset);
  offset += scene.durationFrames;
}

const entry = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0">
<script type="module" src="/frame.js"></script></body></html>`;
const frameSource = `
import {createLab} from '/lab.js';
const width=${width},height=${height};
import {createCharacterArt} from '/character.js';
const character=${JSON.stringify({coat:character?.coat||null})};
async function loadImage(src) {
  const image=new Image();
  image.src=src;
  await image.decode();
  return image;
}
const uploaded=${Boolean(character?.image)};
const source=await loadImage(uploaded?'/character-upload.png':'/kim.png');
const characterArt=createCharacterArt(source,character,uploaded?source:null);
const {render}=createLab(document.body,{width,height,characterArt});
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d');
const font=Math.round(Math.min(width,height)*0.049);
const maxWidth=Math.min(width*0.86,height*1.25);
function caption(lines) {
  ctx.font='700 '+font+'px sans-serif';
  ctx.textAlign='center';
  ctx.lineJoin='round';
  ctx.lineWidth=Math.max(3,font*.19);
  ctx.strokeStyle='#10101b';
  ctx.fillStyle='#fff';
  for(const [index,line] of lines.entries()) {
    const y=height*.90-(lines.length-1-index)*font*1.25;
    ctx.strokeText(line,width/2,y,maxWidth);
    ctx.fillText(line,width/2,y,maxWidth);
  }
}
window.renderFrames=(frames)=>frames.map(({frame,action,lines,acting})=>{
  render(frame,action,acting);
  caption(lines);
  return canvas.toDataURL('image/jpeg',.92).split(',')[1];
});
`;

const sources = new Map([['/frame.js',frameSource],['/three.mjs',await readFile(
  new URL('../../public/js/vendor/qtb-motion-3d-deps.mjs',import.meta.url)
)]]);
for(const name of ['lab','timing','character','limbs','space','vortex','touch-rig']){
  sources.set('/'+name+'.js',await readFile(new URL('../src/creator-25d/'+name+'.js',import.meta.url)));
}

async function* frames(page){
  let count=0, reported=0;
  for(const scene of plannedScenes){
    const {pages,shots,performance}=scene;
    for(let start=0;start<scene.durationFrames;start+=8){
      const chunk=Array.from({length:Math.min(8,scene.durationFrames-start)},(_,offset)=>{
        const index=start+offset;
        const ratio=index/scene.durationFrames;
        const acting=samplePerformance(performance,(index+0.5)/fps);
        const lines=performance?acting.lines:pages[Math.min(pages.length-1,Math.floor(ratio*pages.length))]||[];
        return {action:scene.action,frame:sampleShot(shots,index,fps),lines,acting};
      });
      const images=await page.evaluate(list=>window.renderFrames(list),chunk);
      for(const data of images)yield Buffer.from(data,'base64');
      count+=images.length;
      const progress=4+Math.floor(86*count/total);
      if(progress!==reported){reported=progress;console.log(JSON.stringify({progress}));}
    }
  }
}

const characterPng=character?.image
  ? Buffer.from(character.image.slice('data:image/png;base64,'.length),'base64')
  : await readFile(new URL('../../public/images/creator-25d/kim.png',import.meta.url));
const browserExecutable=await resolveBrowserExecutable();
const browser=await chromium.launch({executablePath:browserExecutable,headless:true,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({viewport:{width,height}});
  let browserError;
  page.on('pageerror',error=>{browserError=error;});
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!=='https://creator-render.test')return route.abort();
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:entry});
    if(url.pathname===(character?.image?'/character-upload.png':'/kim.png')) {
      return route.fulfill({contentType:'image/png',body:characterPng});
    }
    if(sources.has(url.pathname))return route.fulfill({contentType:'text/javascript',body:sources.get(url.pathname)});
    return route.fulfill({status:404,body:''});
  });
  await page.goto('https://creator-render.test/');
  if(browserError)throw browserError;
  await page.waitForFunction(()=>typeof window.renderFrames==='function',{},{timeout:20000});
  const encoder=spawn(process.env.FFMPEG_PATH||'ffmpeg',['-hide_banner','-loglevel','error','-y','-f','image2pipe','-vcodec','mjpeg',
    '-framerate',String(fps),'-i','pipe:0','-frames:v',String(total),'-an',
    '-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',output
  ],{stdio:['pipe','ignore','inherit']});
  const completed=once(encoder,'close').then(([code])=>{if(code!==0)throw Error('FFmpeg chưa xuất được video 2.5D.');});
  try{
    await Promise.all([completed,pipeline(Readable.from(frames(page)),encoder.stdin)]);
  }finally{
    if(encoder.exitCode===null&&encoder.signalCode===null)encoder.kill();
  }
}finally{
  await browser.close();
}
const audit = await auditCreatorFrames(output,total,cuts);
console.log(JSON.stringify({audit:{...audit,
  dark:audit.dark.slice(0,12), bright:audit.bright.slice(0,12), flashes:audit.flashes.slice(0,12),
  motionSpikes:audit.motionSpikes.slice(0,12),
}}));
