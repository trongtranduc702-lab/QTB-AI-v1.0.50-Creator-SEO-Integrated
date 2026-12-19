import express from 'express';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {createReadStream,constants as fsConstants} from 'node:fs';
import {mkdir,mkdtemp,realpath,rm,stat} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {pipeline} from 'node:stream/promises';
import protocol from '../services/claude-video-protocol.js';
import {installedSkills,renderWithAgent} from './agent.mjs';
import {checkRenderer} from './renderer.mjs';

function safeEqual(a,b) {
  const x=Buffer.from(a),y=Buffer.from(b);
  return x.length===y.length&&timingSafeEqual(x,y);
}

export function createWorker({token,workDir,skills,render,maxAgeMs=600000,jobTimeoutMs=23*60*1000}) {
  const app=express(),jobs=new Map();
  const found=id=>protocol.validId(id)?jobs.get(id):null;
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(!safeEqual(req.get('authorization')||'','Bearer '+token)){
      res.status(401).json({success:false,error:'Xác thực worker Claude thất bại.'});
      return;
    }
    next();
  });
  app.use(express.json({limit:'12mb'}));
  const remove=async job=>{
    clearTimeout(job.expiry);
    jobs.delete(job.id);
    if(job.dir)await rm(job.dir,{recursive:true,force:true});
  };
  app.get('/health',(_req,res)=>res.json({success:true,skills:[...skills.keys()]}));
  app.post('/jobs',(req,res)=>{
    if(jobs.size>=6||[...jobs.values()].some(job=>job.status==='running')){
      res.status(429).json({success:false,error:'Worker Claude đang dựng video. Vui lòng thử lại.'});
      return;
    }
    let input;
    try{input=protocol.normalize(req.body)}catch(error){return res.status(400).json({success:false,error:error.message})}
    const skillPath=skills.get(input.template.source);
    if(!skillPath)return res.status(503).json({success:false,error:'Worker chưa cài skill '+input.skill.name+'.'});
    const id=randomBytes(12).toString('hex');
    const controller=new AbortController();
    const job={...input,id,skillPath,controller,status:'running',progress:7};
    jobs.set(id,job);
    res.status(202).json({success:true,id});
    job.promise=(async()=>{
      const timeout=setTimeout(()=>controller.abort(Error('Worker Claude quá thời gian dựng.')),jobTimeoutMs);
      timeout.unref();
      try{
        job.dir=await mkdtemp(path.join(workDir,'video-'));
        job.cwd=path.join(job.dir,'job');
        job.render=path.join(job.cwd,'render');
        job.input=path.join(job.cwd,'input');
        job.configDir=path.join(job.dir,'claude-config');
        await Promise.all([mkdir(job.cwd,{mode:0o700}),mkdir(job.configDir,{mode:0o700})]);
        job.file=await render(job,controller.signal,n=>{job.progress=n});
        controller.signal.throwIfAborted();
        job.status='completed';
        job.progress=100;
      }catch(error){
        const cancelled=controller.signal.reason?.name==='AbortError';
        job.status=cancelled?'cancelled':'failed';
        const message=String(error?.message||'');
        const known=/^(Skill chưa tạo output\.mp4 hợp lệ\.|Skill xuất MP4 sai thời lượng hoặc kích thước\.|MP4 đã chuẩn hóa vượt giới hạn dung lượng\.|Claude Agent SDK chưa nạp được skill [a-z0-9-]+\.|Claude Agent đã dừng trước khi hoàn thành video\.|Claude Agent chưa hoàn tất lượt dựng\.|Worker Claude quá thời gian dựng\.)$/;
        job.error=cancelled?'Đã hủy lượt dựng Claude.':known.test(message)?message:'Claude chưa dựng được MP4. Kiểm tra cấu hình, tài nguyên của skill và hạn mức API trên worker.';
        if(!cancelled)console.error('[claude-video-worker]',id,known.test(message)?message:(error?.name||'Error'));
      }finally{
        clearTimeout(timeout);
        if(job.discard)await remove(job);
        else{
          job.expiry=setTimeout(()=>void remove(job).catch(()=>{}),maxAgeMs);
          job.expiry.unref();
        }
      }
    })().catch(error=>console.error('[claude-video-worker] cleanup:',error.name));
  });
  app.get('/jobs/:id',(req,res)=>{
    const job=found(req.params.id);
    if(!job)return res.status(404).json({success:false,error:'Tác vụ Claude không còn trên worker.'});
    res.json({success:true,status:job.status,progress:job.progress,error:job.error,...(job.status==='completed'&&Number.isFinite(job.providerCostUsd)?{providerCostUsd:job.providerCostUsd}:{})});
  });
  app.get('/jobs/:id/video',async(req,res)=>{
    const job=found(req.params.id);
    if(job?.status!=='completed')return res.status(404).json({success:false,error:'MP4 chưa sẵn sàng.'});
    try{
      const info=await stat(job.file);
      res.set({'Content-Type':'video/mp4','Content-Length':String(info.size),'X-Content-Type-Options':'nosniff'});
      await pipeline(createReadStream(job.file,{flags:fsConstants.O_RDONLY|fsConstants.O_NOFOLLOW}),res);
    }catch(error){if(!res.headersSent)res.status(404).end();else res.destroy();}
  });
  app.delete('/jobs/:id',async(req,res)=>{
    const job=found(req.params.id);
    if(job?.status==='running'){job.discard=true;job.controller.abort();}
    else if(job)await remove(job);
    res.status(204).end();
  });
  app.use((error,_req,res,_next)=>res.status(error.status===413?413:400).json({success:false,error:'Nội dung tác vụ worker không hợp lệ.'}));
  return {app,close:async()=>{
    for(const job of jobs.values()){job.discard=true;job.controller.abort();}
    await Promise.all([...jobs.values()].map(async job=>{await job.promise;await remove(job);}));
  }};
}

async function main(){
  const token=String(process.env.QTB_CLAUDE_VIDEO_WORKER_TOKEN||'').trim();
  const apiKey=String(process.env.QTB_CLAUDE_VIDEO_API_KEY||'').trim();
  const sourceDir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'skills');
  const configuredWorkDir=String(process.env.QTB_CLAUDE_VIDEO_WORK_DIR||'');
  if(token.length<32||!apiKey||!path.isAbsolute(sourceDir)||!path.isAbsolute(configuredWorkDir)){
    throw Error('Cần token worker, Claude API key và đường dẫn tuyệt đối cho thư mục skill và tác vụ.');
  }
  await mkdir(configuredWorkDir,{recursive:true,mode:0o700});
  const workDir=await realpath(configuredWorkDir);
  if(/[,\r\n]/.test(workDir)||((await stat(workDir)).mode&0o077))throw Error('Thư mục tác vụ worker phải có quyền 0700.');
  await checkRenderer();
  const skills=await installedSkills(sourceDir);
  const sdk=await import('@anthropic-ai/claude-agent-sdk');
  const {z}=await import('zod');
  const model=process.env.CLAUDE_MODEL_MID||'claude-sonnet-5-5';
  const maxTurns=Math.min(60,Math.max(1,Math.floor(Number(process.env.CREATOR_MAX_TURNS)||35)));
  const maxBudgetUsd=Number(process.env.QTB_CLAUDE_VIDEO_MAX_USD||1);
  if(!Number.isFinite(maxBudgetUsd)||maxBudgetUsd<=0)throw Error('QTB_CLAUDE_VIDEO_MAX_USD phải là số dương.');
  const worker=createWorker({token,workDir,skills,render:(job,signal,onProgress)=>
    renderWithAgent(job,{sdk,z,apiKey,model,maxTurns,maxBudgetUsd,signal,onProgress})});
  const port=Number(process.env.QTB_CLAUDE_VIDEO_WORKER_PORT||3087);
  const host=process.env.QTB_CLAUDE_VIDEO_WORKER_HOST||'127.0.0.1';
  const server=worker.app.listen(port,host,()=>console.log(`Claude Agent worker listening on ${host}:${port}, ${skills.size}/8 nhóm sẵn sàng.`));
  for(const name of ['SIGTERM','SIGINT'])process.once(name,()=>{
    server.close();
    void worker.close().catch(()=>{process.exitCode=1;}).finally(()=>server.closeAllConnections());
  });
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  main().catch(error=>{console.error('[claude-video-worker]',error.message);process.exitCode=1;});
}
