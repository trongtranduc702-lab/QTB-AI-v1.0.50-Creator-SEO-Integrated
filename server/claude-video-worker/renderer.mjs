import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import path from 'node:path';
import {lstat,unlink} from 'node:fs/promises';
import protocol from '../services/claude-video-protocol.js';

const execute=promisify(execFile);
export const programs=['bash','node','python3','ffmpeg','ffprobe','chromium','remotion','magick','blender'];
const commandPaths={bash:'/bin/bash',node:'/usr/local/bin/node',python3:'/usr/bin/python3',ffmpeg:'/usr/bin/ffmpeg',
  ffprobe:'/usr/bin/ffprobe',chromium:'/usr/bin/chromium',remotion:'/opt/qtb-render/node_modules/.bin/remotion',
  magick:'/usr/local/bin/magick',blender:'/usr/bin/blender'};
const docker=()=>process.env.QTB_CLAUDE_VIDEO_DOCKER||'docker';
const image=()=>process.env.QTB_CLAUDE_VIDEO_IMAGE||'qtb-claude-render:1';

export async function checkRenderer(){
  const {stdout}=await execute(docker(),['info','--format','{{json .SecurityOptions}}'],{timeout:10000});
  if(!JSON.parse(stdout).some(option=>option.includes('name=rootless')))throw Error('Worker cần Docker rootless.');
  await execute(docker(),['image','inspect',image()],{timeout:10000,maxBuffer:128*1024});
}

export function containerArgs(job,program,args){
  if(!Object.hasOwn(commandPaths,program)||!Array.isArray(args)||args.length>64||
     args.some(arg=>typeof arg!=='string'||arg.includes('\0'))||args.join('').length>24000)throw Error('Lệnh render không hợp lệ.');
  const mounts=[[job.input,true],[job.skillPath,true],[job.render,false]];
  for(const [directory] of mounts)if(!path.isAbsolute(directory)||/[,\r\n]/.test(directory))throw Error('Đường dẫn render không hợp lệ.');
  return ['run','--rm','--init','--pull','never','--name','qtb-claude-'+job.id,'--network','none',
    '--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','256','--cpus','2','--memory','3g',
    '--shm-size','256m','--ulimit','fsize=1073741824:1073741824','--tmpfs','/tmp:rw,nosuid,nodev,size=768m',
    '--workdir',job.render,...mounts.flatMap(([directory,readonly])=>
      ['--mount',`type=bind,source=${directory},target=${directory}${readonly?',readonly':''}`]),
    image(),commandPaths[program],...args];
}

export async function runContainer(job,program,args,signal) {
  signal.throwIfAborted();
  const command=containerArgs(job,program,args);
  try{
    return await execute(docker(),command,{signal,timeout:240000,maxBuffer:256*1024,windowsHide:true});
  }catch(error){
    await execute(docker(),['rm','--force','qtb-claude-'+job.id],{timeout:10000}).catch(()=>{});
    signal.throwIfAborted();
    throw error;
  }
}

export async function finishMp4(job,signal,run=runContainer){
  const input=path.join(job.render,'output.mp4');
  const output=path.join(job.render,'qtb-result.mp4');
  const check=await lstat(input).catch(()=>null);
  if(!check?.isFile()||check.size===0||check.size>protocol.maxBytes)throw Error('Skill chưa tạo output.mp4 hợp lệ.');
  const {stdout}=await run(job,'ffprobe',['-v','error','-protocol_whitelist','file','-show_streams','-show_format','-of','json',input],signal);
  const data=JSON.parse(stdout);
  const visual=data.streams.find(stream=>stream.codec_type==='video'&&!stream.disposition?.attached_pic);
  const seconds=Number(visual?.duration||data.format?.duration);
  const expected=job.frames/job.fps;
  if(!visual||visual.width<240||visual.height<240||visual.width>4096||visual.height>4096||
    !Number.isFinite(seconds)||Math.abs(seconds-expected)>Math.max(.5,expected*.035))throw Error('Skill xuất MP4 sai thời lượng hoặc kích thước.');
  const pts=expected/seconds;
  await unlink(output).catch(error=>{if(error.code!=='ENOENT')throw error});
  const filter=`setpts=${pts.toFixed(8)}*(PTS-STARTPTS),scale=${job.width}:${job.height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${job.width}:${job.height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${job.fps},tpad=stop_mode=clone:stop_duration=1`;
  await run(job,'ffmpeg',['-nostdin','-y','-v','error','-protocol_whitelist','file','-i',input,'-map','0:'+visual.index,
    '-map_metadata','-1','-map_chapters','-1','-an','-sn','-dn','-vf',filter,'-frames:v',String(job.frames),
    '-threads','2','-c:v','libx264','-preset','veryfast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',output],signal);
  const final=await lstat(output);
  if(!final.isFile()||!final.size||final.size>protocol.maxBytes)throw Error('MP4 đã chuẩn hóa vượt giới hạn dung lượng.');
  return output;
}
