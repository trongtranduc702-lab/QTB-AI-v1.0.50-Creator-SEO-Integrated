import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {resolveBrowserExecutable} from './browser-executable.mjs';
const require=createRequire(import.meta.url),core=require('../../public/js/qtb-html-studio-core.js');
const narration=require('../../server/services/video-eleven-narration.js');
const [input,output]=process.argv.slice(2);let browser,encoder;const narrationController=new AbortController();
async function main(){
 const project=core.validate(JSON.parse(fs.readFileSync(input,'utf8'))),[width,height]=core.dimensions(project.ratio),frames=Math.round(project.duration*30);
 browser=await chromium.launch({headless:true,executablePath:await resolveBrowserExecutable(),args:process.env.QTB_CHROMIUM_NO_SANDBOX==='1'?['--no-sandbox']:[]});
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'no-preference'});
 await context.route('**/*',route=>route.abort());
 const page=await context.newPage();await page.setContent(core.html(project,true),{waitUntil:'load'});await page.evaluate(()=>window.__studioReady);
 fs.mkdirSync(path.dirname(output),{recursive:true});
 encoder=spawn(process.env.FFMPEG_PATH||'ffmpeg',['-y','-f','image2pipe','-vcodec','mjpeg','-framerate','30','-i','pipe:0','-an','-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart',output],{stdio:['pipe','ignore','pipe']});
 let log='',failure;encoder.stderr.on('data',b=>log=(log+b).slice(-2000));encoder.stdin.on('error',e=>{failure=e});
 const finished=new Promise((resolve,reject)=>{encoder.on('error',reject);encoder.on('close',code=>code===0?resolve():reject(Error('FFmpeg không xuất được MP4: '+log.slice(-350))))});finished.catch(e=>{failure=e});
 let stableFrame,stableKey=null;
 for(let i=0;i<frames;i++){
  if(failure)throw failure;
  const key=await page.evaluate(t=>window.__studioSeek(t),i/30);
  let frame;
  if(key!==null&&key===stableKey)frame=stableFrame;
  else {
   frame=await page.screenshot({type:'jpeg',quality:92});
   stableKey=key;
   stableFrame=key===null?undefined:frame;
  }
  if(!encoder.stdin.write(frame))await once(encoder.stdin,'drain');
  if(i%30===0)process.stdout.write(JSON.stringify({progress:Math.round(i/frames*98)})+'\n');
 }
 encoder.stdin.end();await finished;await browser.close();browser=null;
 if(project.scenes.some(scene=>scene.voice))await narration.mux(output,project.scenes,{signal:narrationController.signal});
 process.stdout.write(JSON.stringify({progress:100})+'\n');
}
let stopping=false;async function stop(){if(stopping)return;stopping=true;narrationController.abort();encoder?.kill('SIGKILL');await browser?.close().catch(()=>{});process.exit(1)}process.on('SIGTERM',stop);process.on('SIGINT',stop);
try{await main()}catch(e){console.error(e.message);encoder?.kill('SIGKILL');await browser?.close().catch(()=>{});process.exitCode=1}
