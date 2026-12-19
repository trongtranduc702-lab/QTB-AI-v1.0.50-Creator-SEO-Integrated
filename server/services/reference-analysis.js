'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const {spawn}=require('child_process');
const TERMINAL=new Set(['done','failed','cancelled']);
const MAX_BYTES=80*1024*1024,MAX_SECONDS=60,TTL=24*60*60*1000;
function segments(cuts,duration){
  if(!Number.isFinite(duration)||duration<.5||duration>MAX_SECONDS+.1)throw Error('Video mẫu phải dài từ 0,5 đến 60 giây.');
  let points=[0];
  for(const cut of [...new Set(cuts)].sort((a,b)=>a-b))if(Number.isFinite(cut)&&cut-points.at(-1)>=.5&&duration-cut>=.5)points.push(cut);
  // Retain actual boundaries, merging excess short shots rather than inventing cuts.
  while(points.length>18){let index=1,shortest=Infinity;for(let i=1;i<points.length;i++){const length=(points[i+1]??duration)-points[i-1];if(length<shortest){shortest=length;index=i}}points.splice(index,1)}
  return points.map((start,i)=>({index:i,start,end:points[i+1]??duration,seconds:(points[i+1]??duration)-start}));
}
function createService({root,ffmpeg='ffmpeg',ffprobe='ffprobe',spawnProcess=spawn,shouldWait=()=>false,clock=Date.now,timeoutMs=180000,onIdle=()=>{}}={}){
  fs.mkdirSync(root,{recursive:true});
  const jobs=new Map(),queue=[];let active=null,closed=false;
  function save(job){const dest=path.join(root,job.id,'job.json'),tmp=dest+'.tmp';fs.writeFileSync(tmp,JSON.stringify(job));fs.renameSync(tmp,dest)}
  // Never silently rerun work after a process restart. Completed reports survive reloads.
  for(const name of fs.readdirSync(root)){
    if(!/^[a-f0-9]{24}$/.test(name))continue;
    try{const job=JSON.parse(fs.readFileSync(path.join(root,name,'job.json'),'utf8'));if(job.id!==name)continue;
      if(!TERMINAL.has(job.status)){job.status='failed';job.error='Máy chủ đã khởi động lại. Hãy phân tích lại video.';save(job);fs.rmSync(path.join(root,name,'input'),{force:true})}jobs.set(name,job);
    }catch(_){/* Ignore incomplete staging records. */}
  }
  function prune(){for(const [id,job]of jobs)if(TERMINAL.has(job.status)&&clock()-job.createdAt>TTL){fs.rmSync(path.join(root,id),{recursive:true,force:true});jobs.delete(id)}}
  prune();
  function view(job){if(!job)return null;return {id:job.id,name:job.name,status:job.status,stage:job.stage,error:job.error||null,createdAt:job.createdAt,expiresAt:job.createdAt+TTL,queuePosition:job.status==='queued'?queue.indexOf(job.id)+1:null,scannedSeconds:job.scannedSeconds||0,framesReady:job.framesReady||0,duration:job.duration||null,result:job.status==='done'?job.result:null}}
  function owned(id,owner){const job=jobs.get(String(id));return job&&job.ownerId===String(owner)?job:null}
  function command(binary,args,signal,onLine){return new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(Error('Đã hủy phân tích.'));
    let child,stdout='',stderr='',pending='',settled=false,stopError=null;
    const stop=error=>{stopError=error;try{if(child)child.kill('SIGKILL');else finish(error)}catch(_){finish(error)}};
    const timer=setTimeout(()=>{stop(Error('Phân tích quá thời gian. Hãy thử video ngắn hơn.'))},timeoutMs);timer.unref?.();
    const abort=()=>stop(Error('Đã hủy phân tích.'));
    function finish(error){if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener('abort',abort);error?reject(error):resolve(stdout)}
    try{child=spawnProcess(binary,args,{windowsHide:true,stdio:['ignore','pipe','pipe']})}catch(_){finish(Error('Không khởi chạy được công cụ media.'));return}
    signal.addEventListener('abort',abort,{once:true});
    child.stdout.on('data',chunk=>{stdout+=String(chunk);if(stdout.length>256*1024){stop(Error('Kết quả media vượt giới hạn.'))}});
    child.stderr.on('data',chunk=>{stderr=(stderr+String(chunk)).slice(-4000);pending+=String(chunk);let end;while((end=pending.indexOf('\n'))>=0){const line=pending.slice(0,end);pending=pending.slice(end+1);onLine?.(line)}if(pending.length>8192)pending=pending.slice(-8192)});
    child.once('error',()=>finish(Error('Thiếu FFmpeg/FFprobe hoặc công cụ không chạy được. Kiểm tra cấu hình máy chủ.')));
    child.once('close',code=>finish(stopError||(code===0?null:Error('Không đọc được video mẫu. Hãy dùng MP4/MOV/WEBM hợp lệ.'))));
  })}
  async function run(job,controller){
    const folder=path.join(root,job.id),input=path.join(folder,'input');
    let timedOut=false;const deadline=setTimeout(()=>{timedOut=true;controller.abort()},300000);deadline.unref?.();
    try{
      job.status='running';job.stage='probe';save(job);
      const probe=JSON.parse(await command(ffprobe,['-v','error','-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm','-show_entries','format=duration:stream=codec_type,width,height,avg_frame_rate','-of','json',input],controller.signal));
      const video=(probe.streams||[]).find(s=>s.codec_type==='video'),duration=Number(probe.format?.duration);
      if(!video||!Number.isFinite(duration)||duration<.5||duration>MAX_SECONDS)throw Error('Video mẫu phải dài từ 0,5 đến 60 giây.');
      const [a,b]=String(video.avg_frame_rate||'0/1').split('/').map(Number),fps=a/b;
      if(!video.width||!video.height||video.width>4096||video.height>4096||video.width*video.height>9000000||!Number.isFinite(fps)||fps>120)throw Error('Video mẫu tối đa 4K, 120 fps. Hãy giảm kích thước trước.');
      job.duration=duration;job.stage='scan';save(job);const cuts=[];
      await command(ffmpeg,['-nostdin','-hide_banner','-threads','1','-filter_threads','1','-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm','-i',input,'-t',String(MAX_SECONDS),'-map','0:v:0','-an','-sn','-dn','-vf',"scale=320:320:force_original_aspect_ratio=decrease,format=rgb24,select='gt(scene,0.32)',showinfo",'-fps_mode','vfr','-f','null','-'],controller.signal,line=>{
        const m=/pts_time:([0-9.]+)/.exec(line);if(m){const time=Number(m[1]);if(Number.isFinite(time)){cuts.push(time);job.scannedSeconds=Math.min(duration,time)}}
      });
      const shots=segments(cuts,duration);job.stage='frames';job.scannedSeconds=duration;save(job);
      for(const shot of shots){
        const file=path.join(folder,`frame-${shot.index}.jpg`),time=shot.start+Math.min(shot.seconds/2,.3);
        await command(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-threads','1','-filter_threads','1','-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,webm','-ss',String(time),'-i',input,'-map','0:v:0','-an','-sn','-frames:v','1','-vf','scale=480:480:force_original_aspect_ratio=decrease','-q:v','4','-threads','1','-y',file],controller.signal);
        if(!fs.existsSync(file)||fs.statSync(file).size<20)throw Error('Không tạo được ảnh đại diện cảnh.');
        job.framesReady++;save(job);
      }
      if(controller.signal.aborted)throw Error('Đã hủy phân tích.');
      const average=duration/shots.length;
      job.result={duration,width:video.width,height:video.height,sceneCount:shots.length,averageSceneSeconds:average,pace:average<2?'Nhanh':average<5?'Vừa':'Chậm',method:'ffmpeg-scene-difference',note:'Điểm cắt được ước lượng từ thay đổi hình ảnh. Không nhận diện AI/quay thật, không phân tích lời nói hoặc âm nhạc.',scenes:shots.map(s=>({...s,thumbnail:`/api/video60/reference-jobs/${job.id}/frame/${s.index}`}))};
      job.status='done';job.stage='done';save(job);
    }catch(error){job.status=controller.signal.aborted&&!timedOut?'cancelled':'failed';job.stage=job.status;job.error=timedOut?'Phân tích vượt quá 5 phút. Hãy thử video ngắn hơn.':(error.code?'Không lưu được báo cáo trên máy chủ. Hãy thử lại sau.':String(error.message||'Không phân tích được video.').slice(0,400));save(job);
    }finally{clearTimeout(deadline);fs.rmSync(input,{force:true});if(job.status!=='done')for(const name of fs.readdirSync(folder))if(/^frame-\d+\.jpg$/.test(name))fs.rmSync(path.join(folder,name),{force:true})}
  }
  function pump(){if(closed||active||!queue.length||shouldWait())return;const id=queue.shift(),job=jobs.get(id);if(!job||job.status!=='queued')return;const controller=new AbortController();active={id,controller};run(job,controller).catch(()=>{console.error('[reference] Không lưu được trạng thái tác vụ.')}).finally(()=>{active=null;if(!closed){try{onIdle()}catch(_){}}pump()})}
  const timer=setInterval(()=>{try{prune();pump()}catch(_){console.warn('[reference] Không cập nhật được hàng đợi.')}},2000);timer.unref?.();
  return {
    maxBytes:MAX_BYTES,
    submit(owner,file){prune();if(closed)throw Error('Dịch vụ đang dừng.');if(jobs.size>=500)throw Error('Kho báo cáo đang đầy. Hãy thử lại sau khi báo cáo cũ hết hạn.');if([...jobs.values()].some(j=>j.ownerId===String(owner)&&!TERMINAL.has(j.status)))throw Error('Bạn đang có một video chờ hoặc đang phân tích.');if(queue.length+(active?1:0)>=8)throw Error('Hàng đợi đang đầy. Hãy thử lại sau.');
      const id=crypto.randomBytes(12).toString('hex'),folder=path.join(root,id);fs.mkdirSync(folder);
      try{fs.renameSync(file.path,path.join(folder,'input'));const job={id,ownerId:String(owner),name:path.basename(String(file.originalname||'Video mẫu')).slice(0,160),status:'queued',stage:'queued',createdAt:clock(),framesReady:0};save(job);jobs.set(id,job);queue.push(id);setImmediate(pump);return view(job)}catch(error){fs.rmSync(folder,{recursive:true,force:true});throw error}
    },
    list(owner){prune();return [...jobs.values()].filter(j=>j.ownerId===String(owner)).sort((a,b)=>b.createdAt-a.createdAt).slice(0,20).map(view)},
    get(id,owner){prune();return view(owned(id,owner))},
    frame(id,index,owner){const j=owned(id,owner);return j?.status==='done'&&/^\d{1,2}$/.test(String(index))&&j.result.scenes.some(s=>s.index===Number(index))?path.join(root,j.id,`frame-${Number(index)}.jpg`):null},
    cancel(id,owner){const job=owned(id,owner);if(!job)return null;if(TERMINAL.has(job.status))return view(job);if(active?.id===id){active.controller.abort();return {...view(job),status:'cancelling'}}const i=queue.indexOf(id);if(i>=0)queue.splice(i,1);job.status='cancelled';job.stage='cancelled';save(job);fs.rmSync(path.join(root,id,'input'),{force:true});return view(job)},
    isRunning:()=>!!active,
    setShouldWait(fn){shouldWait=fn},
    setOnIdle(fn){onIdle=fn},
    async close(){closed=true;clearInterval(timer);active?.controller.abort();while(active)await new Promise(resolve=>setTimeout(resolve,10))}
  };
}
let singleton;
function getService(){if(!singleton){const {DATA_ROOT}=require('../storage');singleton=createService({root:path.join(DATA_ROOT,'reference-analysis'),ffmpeg:process.env.FFMPEG_PATH||'ffmpeg',ffprobe:process.env.FFPROBE_PATH||'ffprobe'})}return singleton}
module.exports={createService,getService,close:()=>singleton?.close(),isRunning:()=>singleton?.isRunning()||false,segments,MAX_BYTES,MAX_SECONDS};
