'use strict';
const fs=require('fs');const path=require('path');const crypto=require('crypto');const {spawnSync}=require('child_process');
const {DATA_ROOT,OUTPUTS_DIR}=require('../server/storage');const q=require('../server/services/creator-quality-gate');const renderProfile=require('../server/services/creator-render-profile');
const FFMPEG=String(process.env.FFMPEG_PATH||'ffmpeg').trim();
function run(args){const r=spawnSync(FFMPEG,args,{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:4*1024*1024});if(r.status!==0)throw new Error(r.stderr||'ffmpeg failed')}
function write(file,obj){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(obj,null,2))}
function makeJob(kind){const id=crypto.randomBytes(10).toString('hex');const jdir=path.join(DATA_ROOT,'creator-render-jobs',id);const odir=path.join(OUTPUTS_DIR,`video60_job_${id}`);fs.mkdirSync(jdir,{recursive:true});fs.mkdirSync(odir,{recursive:true});const out=path.join(odir,'output.mp4');const [w,h]=renderProfile.ratioSize('9:16',false);
  if(kind==='good') run(['-y','-f','lavfi','-i',`testsrc2=size=${w}x${h}:rate=30:duration=4`,'-f','lavfi','-i','sine=frequency=600:sample_rate=48000:duration=4','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-r','30','-af',renderProfile.SOCIAL_LOUDNESS_FILTER,'-c:a','aac','-shortest',out]);
  else if(kind==='frozen') run(['-y','-f','lavfi','-i',`color=c=blue:size=${w}x${h}:rate=30:duration=4`,'-f','lavfi','-i','sine=frequency=600:sample_rate=48000:duration=4','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-r','30','-c:a','aac','-shortest',out]);
  else run(['-y','-f','lavfi','-i',`color=c=black:size=${w}x${h}:rate=30:duration=4`,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','4','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-r','30','-c:a','aac','-shortest',out]);
  const caption=kind!=='bad'?'Mẫu kiểm tra chất lượng video.':'Đây là một caption cố tình rất dài để tạo blocker trong Quality Gate '.repeat(8);
  const spec={id,ratio:'9:16',plan:{scenes:[{start:0,end:2,caption},{start:2,end:4,caption:kind!=='bad'?'Cảnh thứ hai ổn định.':caption}]},assets:[],source:{id:'test-source'}};
  const status={id,status:'completed',preview:false,outputUrl:`/outputs/video60_job_${id}/output.mp4`,createdAt:Date.now(),finishedAt:Date.now()};write(path.join(jdir,'spec.json'),spec);write(path.join(jdir,'status.json'),status);return{id,jdir,odir};}
function clean(x){try{fs.rmSync(x.jdir,{recursive:true,force:true});fs.rmSync(x.odir,{recursive:true,force:true})}catch(_){}}
const jobs=[];
try {
  const good=makeJob('good');jobs.push(good);
  const gr=q.runJob(good.id);
  if(gr.verdict!=='PASS'||gr.score!==100)throw new Error(`good quality unexpectedly ${gr.verdict} ${gr.score}`);
  const bad=makeJob('bad');jobs.push(bad);
  const br=q.runJob(bad.id);
  if(br.verdict!=='FAIL')throw new Error(`bad quality expected FAIL, got ${br.verdict}`);
  for(const code of ['black_frames','audio_silence','caption_overflow_risk']) {
    if(!br.issues.some(x=>x.code===code))throw new Error(code+' not detected');
  }
  if(!br.repairableSceneIndexes?.length)throw new Error('repairable scene indexes missing');
  const frozen=makeJob('frozen');jobs.push(frozen);
  const fr=q.runJob(frozen.id);
  if(!fr.issues.some(x=>x.code==='freeze_long')||fr.metrics.freezeSeconds<3.5)throw new Error('trailing freeze not detected');
  console.log(`Quality Gate functional PASS · moving ${gr.verdict} ${gr.score}/100 · black/silent ${br.verdict} · frozen ${fr.verdict} ${fr.metrics.freezeSeconds.toFixed(2)}s`);
} finally {jobs.forEach(clean)}
