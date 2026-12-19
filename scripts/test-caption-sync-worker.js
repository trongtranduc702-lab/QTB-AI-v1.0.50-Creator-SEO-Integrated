'use strict';
const fs=require('fs');
const os=require('os');
const path=require('path');
const {spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..');
const ffmpeg=String(process.env.FFMPEG_PATH||'ffmpeg').trim();
const ffprobe=String(process.env.FFPROBE_PATH||'ffprobe').trim();
const jobId='f45f45f45f45f45f45f4';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-v450-worker-'));
const jobDir=path.join(temp,'creator-render-jobs',jobId);fs.mkdirSync(jobDir,{recursive:true});
const source=path.join(temp,'source.mp4');
const asset=path.join(temp,'asset.jpg');
const voice=path.join(temp,'voice.mp3');
function run(cmd,args,opts={}){const r=spawnSync(cmd,args,{windowsHide:true,encoding:'utf8',...opts});if(r.status!==0)throw new Error(`${cmd} failed: ${String(r.stderr||r.stdout||'').slice(-1400)}`);return r;}
function scene(start,end,caption,role,extra={}){return {start,end,caption,reason:'QTB v4.50 worker integration scene',effect:'none',sceneRole:role,cameraMove:'static',cameraIntensity:.5,anchorX:.5,anchorY:.5,motionMode:'clean',transition:'cut',useMedia:false,assetIndex:-1,...extra};}
try{
  run(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','testsrc2=size=360x640:rate=30','-f','lavfi','-i','sine=frequency=330:sample_rate=48000','-t','3.2','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac','-shortest',source],{timeout:60000});
  run(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c=blue:size=800x500','-frames:v','1',asset],{timeout:30000});
  run(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','sine=frequency=660:sample_rate=48000','-t','4.0','-c:a','libmp3lame','-b:a','128k',voice],{timeout:30000});
  const mock=path.join(temp,'mock-speech.cjs');
  fs.writeFileSync(mock,`const p=${JSON.stringify(path.join(root,'server/services/openai-core.js'))};require.cache[p]={id:p,filename:p,loaded:true,exports:{probeDuration:()=>4,isConfigured:()=>true,transcribeAudioTimed:async()=>({words:[{word:'Xin',start:.3,end:.6},{word:'chào',start:.8,end:1.5},{word:'bạn.',start:2.1,end:2.7}]})}};`);
  const assetId='a45a45a45a45a45a45a4';
  const spec={
    id:jobId,projectId:'local-v450test',
    source:{id:'b45b45b45b45b45b45b4',path:source,originalName:'source.mp4',mime:'video/mp4'},
    plan:{title:'QTB v4.50 smoke',summary:'asset + karaoke + voice mix',scenes:[
      scene(0,1.4,'ASSET ENGINE SMART CROP','hook',{assetId,assetTransform:{fit:'fit',zoom:1.2,anchorX:1,anchorY:0}}),
      scene(1.4,2.9,'KARAOKE VOICE MIX OK','ending')
    ]},
    style:{captionPosition:'bottom',captionStyle:'bold',transitionStyle:'soft'},
    creatorSuite:{voice:{mode:'mix',volume:.8,sourceVolume:.15},subtitles:{enabled:true,sync:'audio',mode:'karaoke',position:'bottom',fontSize:32,marginV:90,outline:2}},
    voiceover:{path:voice,provider:'selftest',voiceId:'tone',speed:1},
    templateId:'',templateData:{},ratio:'9:16',previewSeconds:0,
    assets:[{id:assetId,path:asset,mime:'image/jpeg',name:'asset.jpg',size:fs.statSync(asset).size,hash:'selftesthash',persistent:true}]
  };
  fs.writeFileSync(path.join(jobDir,'spec.json'),JSON.stringify(spec,null,2));
  fs.writeFileSync(path.join(jobDir,'status.json'),JSON.stringify({id:jobId,status:'queued',progress:1,createdAt:Date.now(),logs:[]}));
  run(process.execPath,['-r',mock,path.join(root,'server','workers','video60-render-job.js'),jobId],{cwd:root,env:{...process.env,DATA_DIR:temp,FFMPEG_PATH:ffmpeg,FFPROBE_PATH:ffprobe},timeout:180000});
  const status=JSON.parse(fs.readFileSync(path.join(jobDir,'status.json'),'utf8'));
  if(status.status!=='completed'||status.progress!==100||!status.outputUrl)throw new Error(`Unexpected worker status: ${JSON.stringify(status).slice(0,900)}`);
  const outDir=path.join(temp,'outputs',`video60_job_${jobId}`);const output=path.join(outDir,'output.mp4');
  if(!fs.existsSync(output)||fs.statSync(output).size<10000)throw new Error('Worker did not create a valid MP4.');
  if(!fs.existsSync(path.join(outDir,'captions.ass')))throw new Error('Karaoke ASS was not generated.');
  const srt=fs.readFileSync(path.join(outDir,'captions.srt'),'utf8');
  if(status.duration<4)throw Error('Voice ending was truncated');
  const actualDuration=Number(run(ffprobe,['-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',output]).stdout);
  if(actualDuration<3.98)throw Error('Final media did not preserve full voice duration');
  if(!srt.includes('00:00:00,300 --> 00:00:01,500')||status.captionSync!=='word'||!status.subtitlesUrl)throw Error('Measured subtitle timing or download metadata missing');
  const ass=fs.readFileSync(path.join(outDir,'captions.ass'),'utf8');
  if(!ass.includes('\\k30')||!ass.includes('\\k70'))throw Error('Word durations not preserved in karaoke');
  // Source-audio branch must also complete with the measured cues.
  spec.voiceover=null;spec.creatorSuite.voice.mode='source';
  fs.writeFileSync(path.join(jobDir,'spec.json'),JSON.stringify(spec));
  run(process.execPath,['-r',mock,path.join(root,'server','workers','video60-render-job.js'),jobId],{cwd:root,env:{...process.env,DATA_DIR:temp},timeout:180000});
  const sourceStatus=JSON.parse(fs.readFileSync(path.join(jobDir,'status.json'),'utf8'));
  if(sourceStatus.status!=='completed'||sourceStatus.captionSync!=='word')throw Error('Source sync failed');
  const probe=run(ffprobe,['-v','error','-show_entries','format=duration,size','-show_streams','-of','json',output],{timeout:15000});
  const meta=JSON.parse(probe.stdout||'{}');const format=meta.format||{};const streams=meta.streams||[];
  if(!streams.some(x=>x.codec_type==='video')||!streams.some(x=>x.codec_type==='audio'))throw new Error('Final MP4 missing video or mixed audio stream.');
  console.log(`[OK] Audio-sync worker (mock timestamps, real FFmpeg): persistent asset + smart crop + karaoke + voice mix · ${Number(format.duration||0).toFixed(2)}s · ${(Number(format.size||0)/1024).toFixed(0)} KB · ${status.scenes} scenes`);
}catch(e){console.error('[LOI] Creator v4.50 worker smoke:',e.message||e);process.exitCode=1}finally{try{fs.rmSync(temp,{recursive:true,force:true})}catch(_){}}
