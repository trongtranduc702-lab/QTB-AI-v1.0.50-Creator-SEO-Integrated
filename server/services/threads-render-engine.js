'use strict';
const fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const {composition}=require('./threads-composition');
const {narrationGraph}=require('./threads-narration');
function command(binary,args,signal,progress){return new Promise((resolve,reject)=>{
  if(signal.aborted)return reject(Error('Đã dừng tác vụ.'));
  let child,error=null,settled=false,pending='',last=0;
  const finish=e=>{if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);e?reject(e):resolve()};
  const stop=e=>{error=e;try{child.kill('SIGKILL')}catch(_){finish(e)}};
  const abort=()=>stop(Error('Đã dừng tác vụ.'));
  const timer=setTimeout(()=>stop(Error('Xuất video vượt quá thời gian cho phép.')),600000);timer.unref?.();
  child=spawn(binary,['-nostdin','-hide_banner','-loglevel','error',...(progress?['-progress','pipe:1','-nostats']:[]),...args],{windowsHide:true,stdio:['ignore',progress?'pipe':'ignore','pipe']});
  signal.addEventListener('abort',abort,{once:true});
  // Do not expose decoder logs or local filesystem paths to clients.
  child.stderr.on('data',()=>{});
  if(progress)child.stdout.on('data',chunk=>{pending+=String(chunk);const lines=pending.split('\n');pending=lines.pop().slice(-8192);for(const line of lines){const m=/^out_time_us=(\d+)/.exec(line);if(m&&Date.now()-last>=250){last=Date.now();progress(Number(m[1])/1e6)}}});
  child.once('error',()=>finish(Error('Không khởi chạy được FFmpeg. Kiểm tra cấu hình máy chủ.')));
  child.once('close',code=>finish(error||(code===0?null:Error('FFmpeg không hoàn tất video. Kiểm tra media và thử lại.'))));
})}
async function renderProject({project,assetPath,audio,folder,signal,onProgress=()=>{},ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',probeDuration,maxOutputBytes=512*1024*1024}){
  const plan=composition({width:project.width,top:project.top,durations:audio.map(a=>a.seconds)},project.scenes.length);
  const narration=path.join(folder,'narration.m4a'),output=path.join(folder,'output.mp4');
  const common=['-y','-threads','1','-filter_threads','1','-filter_complex_threads','1'];
  const voice=[...common];audio.forEach(a=>voice.push('-i',a.path));
  voice.push('-filter_complex',narrationGraph(audio.map(a=>a.seconds)),'-map','[voice]','-c:a','aac','-b:a','160k',narration);
  onProgress({stage:'audio'});await command(ffmpeg,voice,signal);
  const args=[...common,'-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm','-stream_loop','-1','-i',assetPath(project.background)];
  for(const scene of project.scenes)args.push('-loop','1','-framerate','30','-i',assetPath(scene.assetId));
  args.push('-i',narration,'-filter_complex',plan.graph,'-map',plan.output,'-map',`${project.scenes.length+1}:a:0`,'-c:a','aac','-b:a','160k','-t',String(plan.duration),'-c:v','libx264','-threads','1','-preset','veryfast','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart','-fs',String(maxOutputBytes),output);
  onProgress({stage:'render',current:0,total:plan.duration});await command(ffmpeg,args,signal,seconds=>onProgress({stage:'render',current:Math.min(seconds,plan.duration-.001),total:plan.duration}));
  const measured=probeDuration(output);
  if(!fs.existsSync(output)||fs.statSync(output).size<1024||!Number.isFinite(measured)||Math.abs(measured-plan.duration)>.5)throw Error('Video đầu ra chưa được xác nhận hợp lệ.');
  fs.rmSync(narration,{force:true});return {path:output,duration:plan.duration};
}
module.exports={renderProject};
