#!/usr/bin/env node
'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawnSync}=require('child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-media-e2e-'));
function run(bin,args,cwd=dir){const r=spawnSync(bin,args,{cwd,encoding:'utf8',maxBuffer:8*1024*1024});if(r.status!==0)throw new Error(`${bin} failed: ${String(r.stderr||r.error?.message||'unknown').slice(-1600)}`);return r.stdout;}
function assert(v,m){if(!v)throw new Error(m);}
try{
  const input=path.join(dir,'input.mp4'), srt=path.join(dir,'captions.srt'), out=path.join(dir,'output.mp4');
  run('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=320x180:rate=24','-f','lavfi','-i','sine=frequency=440:sample_rate=44100','-t','2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',input]);
  fs.writeFileSync(srt,'1\n00:00:00,200 --> 00:00:01,600\nQTB.AI media smoke\n','utf8');
  run('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',input,'-vf',`subtitles=${srt.replace(/\\/g,'/')}`,'-c:v','libx264','-preset','veryfast','-c:a','copy','-movflags','+faststart',out]);
  const meta=JSON.parse(run('ffprobe',['-v','error','-show_entries','format=duration','-show_entries','stream=codec_type,codec_name,width,height','-of','json',out]));
  const streams=meta.streams||[]; const video=streams.find(x=>x.codec_type==='video'); const audio=streams.find(x=>x.codec_type==='audio'); const dur=Number(meta.format?.duration||0);
  assert(video?.codec_name==='h264','output video is not H.264');
  assert(audio?.codec_name==='aac','output audio is not AAC');
  assert(video.width===320&&video.height===180,'unexpected output size');
  assert(dur>=1.8&&dur<=2.2,`unexpected duration ${dur}`);
  assert(fs.statSync(out).size>20000,'output file too small');
  console.log(JSON.stringify({ok:true,version:'1.0.2',duration:dur,video:video.codec_name,audio:audio.codec_name,size:fs.statSync(out).size,subtitleBurn:true},null,2));
}catch(e){console.error(JSON.stringify({ok:false,error:e.message},null,2));process.exit(1);}finally{fs.rmSync(dir,{recursive:true,force:true});}
