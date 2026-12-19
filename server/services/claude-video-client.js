'use strict';
const fs=require('node:fs');
const {pipeline}=require('node:stream/promises');
const {Readable,Transform}=require('node:stream');
const {setTimeout:delay}=require('node:timers/promises');
const {maxBytes,validId,getTemplate}=require('./claude-video-protocol');

function configuration() {
  const token=String(process.env.QTB_CLAUDE_VIDEO_WORKER_TOKEN||'').trim();
  if(token.length<32)return null;
  try{
    const root=new URL(process.env.QTB_CLAUDE_VIDEO_WORKER_URL);
    const loopback=['127.0.0.1','localhost','[::1]'].includes(root.hostname);
    if(root.username||root.password||root.search||root.hash||(!loopback&&root.protocol!=='https:')||
        !['http:','https:'].includes(root.protocol))return null;
    return {url:root.href.replace(/\/$/,''),token};
  }catch{return null}
}

async function request(config,path,options={},signal) {
  const timeout=AbortSignal.timeout(options.download?120000:12000);
  try {
    return await fetch(config.url+path,{
      method:options.method||'GET',redirect:'error',
      headers:{Authorization:'Bearer '+config.token,...(options.body?{'Content-Type':'application/json'}:{})},
      body:options.body?JSON.stringify(options.body):undefined,
      signal:signal?AbortSignal.any([signal,timeout]):timeout,
    });
  } catch(error) {
    signal?.throwIfAborted();
    throw Error('Không kết nối được worker dựng video Claude.',{cause:error});
  }
}

async function json(config,path,options,signal) {
  const response=await request(config,path,options,signal);
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data?.success)throw Error(data?.error||'Worker Claude không nhận được tác vụ.');
  return data;
}

async function status(templateId) {
  const found=getTemplate(templateId);
  if(!found)return {ready:false,reason:'Mẫu này không dùng Claude Agent SDK.'};
  const config=configuration();
  if(!config)return {ready:false,reason:'Máy chủ chưa kết nối worker Claude Agent SDK.'};
  try{
    const {skills}=await json(config,'/health');
    const ready=Array.isArray(skills)&&skills.includes(found.template.source);
    return {ready,reason:ready?'':'Worker chưa có skill '+found.skill.name+'.'};
  } catch(error){return {ready:false,reason:error.message}}
}

async function render(props,texts,output,signal,progress) {
  const config=configuration();
  if(!config)throw Error('Máy chủ chưa kết nối worker Claude Agent SDK.');
  const input={templateId:props.templateId,orientation:props.orientation,
    scenes:props.scenes.map((scene,i)=>({text:texts[i],frames:scene.durationFrames,image:scene.imageSrc??null}))};
  let jobId,providerCostUsd=null;
  try{
    // Submit with its own deadline so a click on Cancel can still clean up an accepted job.
    const start=await json(config,'/jobs',{method:'POST',body:input});
    if(!validId(start.id))throw Error('Worker Claude trả mã video không hợp lệ.');
    jobId=start.id;
    signal.throwIfAborted();
    for(;;){
      const job=await json(config,'/jobs/'+jobId,{},signal);
      if(job.status==='completed'){providerCostUsd=Number.isFinite(Number(job.providerCostUsd))?Math.max(0,Number(job.providerCostUsd)):null;break;}
      if(job.status==='failed'||job.status==='cancelled')throw Error(job.error||'Worker Claude chưa xuất được MP4.');
      if(job.status!=='running')throw Error('Worker Claude trả trạng thái không hợp lệ.');
      progress(Math.min(87,Math.max(7,Number(job.progress)||7)));
      await delay(1500,undefined,{signal});
    }
    const file=await request(config,'/jobs/'+jobId+'/video',{download:true},signal);
    const length=Number(file.headers.get('content-length'));
    if(!file.ok||!file.body||!file.headers.get('content-type')?.startsWith('video/mp4')||
        !Number.isSafeInteger(length)||length<=0||length>maxBytes)throw Error('MP4 từ worker Claude không hợp lệ.');
    let received=0;
    const limit=new Transform({transform(chunk,_encoding,done){
      received+=chunk.length;
      done(received>length?Error('MP4 từ worker Claude vượt kích thước khai báo.'):null,chunk);
    }});
    await pipeline(Readable.fromWeb(file.body),limit,fs.createWriteStream(output,{flags:'wx',mode:0o600}),{signal});
    if(received!==length)throw Error('Chưa tải đủ MP4 từ worker Claude.');
    progress(90);
    return {providerCostUsd};
  }catch(error){
    signal.throwIfAborted();
    throw error;
  }finally{
    if(jobId)await request(config,'/jobs/'+jobId,{method:'DELETE'}).catch(()=>{});
  }
}

module.exports={status,render};
