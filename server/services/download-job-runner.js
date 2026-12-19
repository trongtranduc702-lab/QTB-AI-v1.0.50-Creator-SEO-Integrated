'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { readDB, writeDB } = require('../data/db');
const { DOWNLOADS_DIR, resolvePublicUrlPath } = require('../storage');
const downloaderTools = require('./downloader-tools');
const subtitle = require('./subtitle');
const videoFx = require('./video-fx');
const usageLimits = require('./usage-limits');
const coinLedger = require('./coin-ledger');
const safetyLimits = require('./safety-limits');
const { friendlyError } = require('./friendly-error');

const YTDLP = downloaderTools.YTDLP;
const FFMPEG = downloaderTools.FFMPEG;
const ASPECT_RATIO = { '9:16': 9/16, '16:9': 16/9, '1:1': 1, '4:5': 4/5 };
const ASPECT_SIZES = { '9:16': [1080,1920], '16:9': [1920,1080], '1:1': [1080,1080], '4:5': [1080,1350] };

class CancelledError extends Error { constructor(message='Công việc đã được hủy.') { super(message); this.code='JOB_CANCELLED'; } }
function now(){ return new Date().toISOString(); }
function asBool(value){ if(typeof value==='boolean') return value; return ['1','true','yes','on'].includes(String(value||'').toLowerCase()); }
function listFiles(dir){
  try { return fs.readdirSync(dir).filter(f=>/\.(mp4|webm|mov|mkv|srt)$/i.test(f)&&!f.endsWith('.part')).map(f=>({name:f,url:'/downloads/'+path.basename(dir)+'/'+encodeURIComponent(f)})); }
  catch(_){ return []; }
}
function getRecord(jobId){ const db=readDB(); return (db.downloads||[]).find(x=>x.id===jobId)||null; }
function updateRecord(jobId, patch={}){
  const db=readDB(); if(!Array.isArray(db.downloads)) db.downloads=[];
  const idx=db.downloads.findIndex(x=>x.id===jobId); if(idx<0) return null;
  const row=db.downloads[idx]; Object.assign(row,patch,{updatedAt:now()}); db.downloads[idx]=row; writeDB(db); return row;
}
function appendRecordLog(jobId, text, extra={}){
  const db=readDB(); if(!Array.isArray(db.downloads)) db.downloads=[];
  const idx=db.downloads.findIndex(x=>x.id===jobId); if(idx<0) return null;
  const row=db.downloads[idx]; row.log=String((row.log||'')+String(text||'')); if(row.log.length>24000) row.log=row.log.slice(-24000); Object.assign(row,extra,{updatedAt:now()}); db.downloads[idx]=row; writeDB(db); return row;
}
function refundDownload(userId, sourceId, amount, note){
  const db=readDB(); const result=coinLedger.refundCoin(db,{userId,amount,feature:'download',type:'refund',sourceId,title:'Hoàn Coin tải video lỗi/hủy',note}); if(result.ok) writeDB(db); return result;
}
function markFallbackUsage(rec, platform, append){
  const db=readDB(); const gate=usageLimits.checkFallback(db,1); if(!gate.ok) throw new Error(gate.error);
  const est=usageLimits.estimateFallbackUsd(1); usageLimits.recordUsage(db,{type:'fallback_download',userId:rec.userId,platform:platform&&platform.id,url:rec.url,downloadId:rec.id,apiCostUsdEstimate:est});
  const idx=(db.downloads||[]).findIndex(d=>d.id===rec.id); if(idx>=0){db.downloads[idx].fallbackUsed=true;db.downloads[idx].apiCostUsdEstimate=est;} writeDB(db);
  if(append) append('• Fallback quota OK. Ước tính chi phí: $'+est+'\n');
}
function buildResizeSpec(width,height,keepAR,bgMode,blurStrength='medium',blurZoom=true){
  const w=parseInt(width,10)||0,h=parseInt(height,10)||0,mode=bgMode==='blur'?'blur':'black';
  const blurMap={soft:{blur:'22:8',dark:-0.06,contrast:1.03,saturation:0.98},medium:{blur:'32:10',dark:-0.10,contrast:1.05,saturation:0.96},strong:{blur:'40:14',dark:-0.14,contrast:1.07,saturation:0.94}};
  const cfg=blurMap[blurStrength]||blurMap.medium; if(!w&&!h)return null;
  if(keepAR&&w&&h){ if(mode==='blur'){const zoom=blurZoom?1.08:1.0,bgW=Math.max(w,Math.round(w*zoom)),bgH=Math.max(h,Math.round(h*zoom));return{kind:'complex',filter:`[0:v]scale=${bgW}:${bgH}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=${cfg.blur},eq=brightness=${cfg.dark}:contrast=${cfg.contrast}:saturation=${cfg.saturation}[bg];[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[v]`};} return{kind:'vf',filter:`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1`}; }
  if(w&&h)return{kind:'vf',filter:`scale=${w}:${h},setsar=1`}; if(w)return{kind:'vf',filter:`scale=${w}:-2,setsar=1`}; if(h)return{kind:'vf',filter:`scale=-2:${h},setsar=1`}; return null;
}
function buildAspectSpec(aspect,bgMode,blurStrength='medium',blurZoom=true){const size=ASPECT_SIZES[aspect];return size?buildResizeSpec(size[0],size[1],true,bgMode,blurStrength,blurZoom):null;}
function ytFormat(quality){if(!quality||quality==='best')return'bv*+ba/b';const h=parseInt(quality,10);return h?`bv*[height<=${h}]+ba/b[height<=${h}]/b`:'bv*+ba/b';}
function safeWatermarkBoxes(raw){if(!raw)return[];const value=Array.isArray(raw)?raw:[];return value.slice(0,3).map(box=>({corner:['br','bl','tr','tl','moving','scatter','custom'].includes(box&&box.corner)?box.corner:'custom',wmX:Number.isFinite(Number(box&&box.wmX))?Math.max(0,Math.round(Number(box.wmX))):null,wmY:Number.isFinite(Number(box&&box.wmY))?Math.max(0,Math.round(Number(box.wmY))):null,wmW:Number.isFinite(Number(box&&box.wmW))?Math.max(10,Math.round(Number(box.wmW))):null,wmH:Number.isFinite(Number(box&&box.wmH))?Math.max(6,Math.round(Number(box.wmH))):null}));}
function checkCancelled(jobId){ const row=getRecord(jobId); if(!row||row.status==='cancelled'||row.cancelRequested) throw new CancelledError(); return row; }
function setProgress(jobId,progress,phase){ const p=Math.max(0,Math.min(99,Math.round(Number(progress)||0))); return updateRecord(jobId,{progress:p,phase:phase||undefined}); }
function runSync(command,args,message){ const r=spawnSync(command,args,{windowsHide:true}); if(r.status!==0) throw new Error(message||`${path.basename(command)} thất bại.`); return r; }
function replaceFile(current,next,original){ if(!next||!fs.existsSync(next))throw new Error('Không tạo được file video trung gian.'); if(current!==original&&current!==next){try{fs.unlinkSync(current)}catch(_){}} return next; }

async function processOneFile(jobId,current,outDir,opts,append){
  const original=current; const outFor=(tag)=>path.join(outDir,path.basename(original,path.extname(original)).slice(0,80)+'.'+tag+'.mp4'); const {aspect,aspectBg,bgBlurStrength,bgBlurZoom,resizeOn,resizeW,resizeH,keepAR,resizeBg,flipH,rotate,trimStart,trimEnd,vietsub,burnSub,subStyle,srcLang,wmOn,wmBoxes,wmCorner,wmMode,wmX,wmY,wmW,wmH}=opts;
  if(aspect!=='original'&&ASPECT_RATIO[aspect]){checkCancelled(jobId);setProgress(jobId,62,'aspect');append(`\n• Đang đổi tỉ lệ video sang ${aspect}...\n`);const spec=buildAspectSpec(aspect,aspectBg,bgBlurStrength,bgBlurZoom),out=outFor('aspect');const args=spec.kind==='complex'?['-y','-i',current,'-filter_complex',spec.filter,'-map','[v]','-map','0:a?','-c:v','libx264','-preset','veryfast','-crf','23','-c:a','aac','-b:a','192k',out]:['-y','-i',current,'-vf',spec.filter,'-c:v','libx264','-preset','veryfast','-crf','23','-c:a','aac','-b:a','192k',out];runSync(FFMPEG,args,'Đổi tỉ lệ video thất bại.');current=replaceFile(current,out,original);}
  if(resizeOn){checkCancelled(jobId);setProgress(jobId,69,'resize');append('\n• Đang resize video...\n');const spec=buildResizeSpec(resizeW,resizeH,keepAR,resizeBg,bgBlurStrength,bgBlurZoom);if(!spec)throw new Error('Thiếu kích thước resize.');const out=outFor('resize');const args=spec.kind==='complex'?['-y','-i',current,'-filter_complex',spec.filter,'-map','[v]','-map','0:a?','-c:v','libx264','-preset','veryfast','-crf','23','-c:a','aac','-b:a','192k',out]:['-y','-i',current,'-vf',spec.filter,'-c:v','libx264','-preset','veryfast','-crf','23','-c:a','aac','-b:a','192k',out];runSync(FFMPEG,args,'Resize video thất bại.');current=replaceFile(current,out,original);}
  if(flipH||rotate){checkCancelled(jobId);setProgress(jobId,75,'transform');append('\n• Đang lật/xoay video...\n');const filters=[];if(flipH)filters.push('hflip');const normalized=((Number(rotate)%360)+360)%360;if(normalized===90)filters.push('transpose=1');else if(normalized===180)filters.push('hflip,vflip');else if(normalized===270)filters.push('transpose=2');else if(normalized)filters.push(`rotate=${normalized}*PI/180:ow=rotw(iw):oh=roth(ih)`);const out=outFor('transform');runSync(FFMPEG,['-y','-i',current,'-vf',filters.join(','),'-c:v','libx264','-preset','veryfast','-crf','23','-c:a','copy',out],'Lật/xoay video thất bại.');current=replaceFile(current,out,original);}
  if(vietsub){checkCancelled(jobId);setProgress(jobId,82,'vietsub');append('\n• Đang tạo Vietsub...\n');const result=await subtitle.makeVietsub(current,outDir,burnSub,append,subStyle,srcLang);if(result&&result.burnedPath)current=replaceFile(current,result.burnedPath,original);}
  if(wmOn){checkCancelled(jobId);setProgress(jobId,90,'watermark');const boxes=wmBoxes.length?wmBoxes:[{corner:wmCorner,wmX,wmY,wmW,wmH}];append(`\n• Đang ${wmMode==='blur'?'làm mờ':'xử lý'} ${boxes.length} vùng watermark...\n`);for(const box of boxes){checkCancelled(jobId);current=replaceFile(current,videoFx.removeWatermark(current,{...box,mode:wmMode}),original);}}
  if(trimStart>0||trimEnd!=null){checkCancelled(jobId);setProgress(jobId,95,'trim');append(`\n• Đang cắt video (${Number(trimStart||0).toFixed(1)}s → ${trimEnd!=null?Number(trimEnd).toFixed(1)+'s':'cuối'})...\n`);current=replaceFile(current,videoFx.trimVideo(current,{start:Number(trimStart)||0,end:trimEnd!=null?Number(trimEnd):null,fast:true}),original);}
  return current;
}

function runYtDlp(jobId,args,append){
  return new Promise((resolve,reject)=>{let spawnErr=null;const child=spawn(YTDLP,args,{windowsHide:true});let lastPersist=0;const onData=buf=>{const text=buf.toString();append(text);const m=text.match(/\[download\]\s+([0-9.]+)%/);if(m&&Date.now()-lastPersist>650){lastPersist=Date.now();const pct=Number(m[1]);setProgress(jobId,Math.max(8,Math.min(55,8+pct*0.47)),'download');}};child.stdout.on('data',onData);child.stderr.on('data',onData);child.on('error',e=>{spawnErr=e});child.on('close',code=>spawnErr?reject(spawnErr):resolve(code));});
}

function cleanRetryArtifacts(outDir){
  try{for(const name of fs.readdirSync(outDir)){if(name==='cookies.txt')continue;const full=path.join(outDir,name);try{fs.rmSync(full,{recursive:true,force:true})}catch(_){}}}catch(_){}
}

async function run(jobId){
  const rec=getRecord(jobId); if(!rec) throw new Error('Không tìm thấy download job.'); const req=rec.request||{}; const outDir=path.join(DOWNLOADS_DIR,jobId); fs.mkdirSync(outDir,{recursive:true});
  const append=text=>appendRecordLog(jobId,text); const cost=Number(rec.coinCost||0); const chargeSourceId=rec.chargeSourceId||rec.id; const url=String(rec.url||req.url||'');
  const opts={aspect:String(req.aspect||rec.aspect||'original'),aspectBg:req.aspectBg==='blur'?'blur':'black',bgBlurStrength:['soft','medium','strong'].includes(req.bgBlurStrength)?req.bgBlurStrength:'medium',bgBlurZoom:req.bgBlurZoom!==false&&req.bgBlurZoom!=='0',resizeOn:asBool(req.resizeOn||req.resize),resizeW:Number(req.resizeW)||0,resizeH:Number(req.resizeH)||0,keepAR:req.keepAR!==false&&req.keepAR!=='0',resizeBg:req.resizeBg==='blur'?'blur':'black',flipH:asBool(req.flipH),rotate:Number(req.rotate)||0,trimStart:Number(req.trimStart)||0,trimEnd:req.trimEnd==null||req.trimEnd===''?null:Number(req.trimEnd),vietsub:asBool(req.vietsub),burnSub:asBool(req.burnSub),subStyle:req.subStyle||{},srcLang:req.srcLang||'auto',wmOn:asBool(req.wmOn||req.watermark),wmBoxes:safeWatermarkBoxes(req.wmBoxes),wmCorner:req.wmCorner||'br',wmMode:req.wmMode==='blur'?'blur':'cover',wmX:req.wmX??null,wmY:req.wmY??null,wmW:req.wmW??null,wmH:req.wmH??null};
  updateRecord(jobId,{status:'running',progress:Math.max(1,Number(rec.progress)||1),phase:'starting',startedAt:rec.startedAt||now(),error:null,cancelRequested:false});
  try{
    checkCancelled(jobId); const parsed=new URL(url); const isLocal=/localhost|127\.0\.0\.1/.test(parsed.hostname); const platform=downloaderTools.platformFromUrl(url); const diag=!isLocal?downloaderTools.status():null; const fallback=downloaderTools.fallbackStatus();
    let videoFiles=[];
    if(isLocal){setProgress(jobId,12,'local-copy');const srcFile=resolvePublicUrlPath(parsed.pathname),dest=path.join(outDir,path.basename(parsed.pathname));append('• Xử lý file local: '+parsed.pathname+'\n');if(!fs.existsSync(srcFile))throw new Error('File không tồn tại: '+srcFile);fs.copyFileSync(srcFile,dest);videoFiles=[path.basename(dest)];}
    else if(diag&&!diag.ready&&fallback.configured){setProgress(jobId,10,'fallback');append('• yt-dlp/ffmpeg chưa sẵn sàng, chuyển sang Smart Fallback Downloader.\n');markFallbackUsage(rec,platform,append);await downloaderTools.downloadViaFallback({url,quality:String(req.quality||rec.quality||'best'),platform,outDir,append});videoFiles=fs.readdirSync(outDir).filter(f=>/\.(mp4|webm|mov|mkv)$/i.test(f));}
    else {
      const quality=String(req.quality||rec.quality||'best'),max=Math.max(1,Math.min(50,Number(req.max||rec.max)||1)),cookiePath=fs.existsSync(path.join(outDir,'cookies.txt'))?path.join(outDir,'cookies.txt'):null;
      const args=[url,'-P',outDir,'-o','%(title).80s [%(id)s].%(ext)s','--playlist-end',String(max),'--restrict-filenames','--no-warnings','--newline','-f',ytFormat(quality),'--merge-output-format','mp4',...downloaderTools.platformArgs(url)];if(cookiePath)args.push('--cookies',cookiePath);if(FFMPEG!=='ffmpeg')args.push('--ffmpeg-location',FFMPEG);if(opts.vietsub)args.push('--write-subs','--write-auto-subs','--sub-langs','vi.*,en.*','--convert-subs','srt');append('• Nền tảng nhận diện: '+platform.label+'\n• Downloader: yt-dlp='+YTDLP+' | ffmpeg='+FFMPEG+'\n');setProgress(jobId,8,'download');await runYtDlp(jobId,args,append);checkCancelled(jobId);videoFiles=fs.readdirSync(outDir).filter(f=>/\.(mp4|webm|mov|mkv)$/i.test(f));
      if(!videoFiles.length&&fallback.configured){append('\n• yt-dlp chưa tải được video, đang thử Smart Fallback Downloader API...\n');markFallbackUsage(rec,platform,append);setProgress(jobId,45,'fallback');await downloaderTools.downloadViaFallback({url,quality,platform,outDir,append});videoFiles=fs.readdirSync(outDir).filter(f=>/\.(mp4|webm|mov|mkv)$/i.test(f));}
    }
    checkCancelled(jobId); if(!videoFiles.length)throw new Error('Không tải được video nào (xem log).'); const safe=safetyLimits.validateDownloadedFiles(outDir);if(!safe.ok)throw new Error(safe.error);setProgress(jobId,58,'postprocess');
    const processed=[];for(const name of videoFiles){checkCancelled(jobId);const original=path.join(outDir,name);let current=await processOneFile(jobId,original,outDir,opts,append);if(videoFiles.length===1){const finalPath=path.join(outDir,'output.mp4');if(current!==finalPath){try{if(fs.existsSync(finalPath))fs.unlinkSync(finalPath)}catch(_){};try{fs.renameSync(current,finalPath);current=finalPath}catch(_){fs.copyFileSync(current,finalPath);current=finalPath}}}processed.push(current);}
    checkCancelled(jobId);const files=listFiles(outDir);if(!files.some(f=>/\.(mp4|webm|mov|mkv)$/i.test(f.name)))throw new Error('Không tạo được video kết quả.');const output=files.find(f=>/\.(mp4|webm|mov|mkv)$/i.test(f.name));append('\n✅ Hoàn tất.\n');updateRecord(jobId,{status:'done',progress:100,phase:'done',files,error:null,outputUrl:output?output.url:null,completedAt:now(),workerPid:null,cancelRequested:false,queuePosition:null,timeoutAt:null,nextAttemptAt:null});try{fs.unlinkSync(path.join(outDir,'cookies.txt'))}catch(_){};return getRecord(jobId);
  }catch(e){const latest=getRecord(jobId)||rec;if(e&&e.code==='JOB_CANCELLED'||latest.status==='cancelled'||latest.cancelRequested){updateRecord(jobId,{status:'cancelled',phase:'cancelled',completedAt:latest.completedAt||now(),workerPid:null,queuePosition:null,timeoutAt:null,nextAttemptAt:null});return getRecord(jobId);}const raw=e&&e.message?e.message:String(e),friendly=downloaderTools.explainDownloadError(raw+'\n'+String(latest.log||'').slice(-6000),url)||friendlyError(raw);append('\n❌ '+friendly+'\n');const refunded=refundDownload(latest.userId,latest.chargeSourceId||chargeSourceId,cost,friendly);updateRecord(jobId,{status:'failed',phase:'failed',error:friendly,refunded:!!refunded.ok,completedAt:now(),workerPid:null,queuePosition:null,timeoutAt:null,nextAttemptAt:null});return getRecord(jobId);}
}

function recoverable(row){return !!(row&&row.runnerVersion>=1&&row.request&&['queued','running'].includes(String(row.status||''))&&!row.cancelRequested);}
module.exports={run,getRecord,updateRecord,appendRecordLog,cleanRetryArtifacts,recoverable,CancelledError};
