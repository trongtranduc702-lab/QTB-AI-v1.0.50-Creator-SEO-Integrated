'use strict';
const express=require('express'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {DATA_ROOT}=require('../storage');
const router=express.Router(),root=path.join(DATA_ROOT,'creator-wizard');
const animation=require('../services/creator-character-animation');
const {parseDialogue}=require('../services/creator-character-dialogue');
const validId=x=>/^[a-f0-9]{24}$/.test(String(x||''));
function fail(msg,status=400){const e=Error(msg);e.status=status;throw e}
function normalize(raw){if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('Storyboard không hợp lệ.');const scenes=raw.scenes;if(!Array.isArray(scenes)||scenes.length<1||scenes.length>40)fail('Storyboard cần 1–40 cảnh.');const ids=new Set();const character=animation.matches(raw.template_id)?animation.normalizeCharacter(raw.character):undefined;return {...(character?{character}:{}),template_id:String(raw.template_id||'').slice(0,80),orientation:['9:16','16:9'].includes(raw.orientation)?raw.orientation:'9:16',duration:[15,30,60,120,180].includes(Number(raw.duration))?Number(raw.duration):30,language:['vi','en','zh'].includes(raw.language)?raw.language:'vi',voice:String(raw.voice||'vi-female-north').slice(0,100),scenes:scenes.map(s=>{const id=String(s?.id||'');const text=String(s?.text||'');const seconds=Number(s?.seconds);if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id)||text.length>5000||!text.trim()||!Number.isFinite(seconds)||seconds<0.5||seconds>600)fail('Cảnh không hợp lệ.');ids.add(id);
const action=s?.action;
if(animation.matches(raw.template_id)&&action!==undefined&&!animation.validAction(action))fail('Hành động 2.5D không hợp lệ.');
return {id,text,seconds,...(animation.matches(raw.template_id)&&action?{action}:{})}})}}
function ownerDir(owner){return path.join(root,crypto.createHash('sha256').update(owner).digest('hex').slice(0,32))}
function file(owner,type,id){if(!validId(id))fail('Không tìm thấy dữ liệu.',404);return path.join(ownerDir(owner),type,id+'.json')}
function read(owner,type,id){try{return JSON.parse(fs.readFileSync(file(owner,type,id),'utf8'))}catch(e){if(e.status)throw e;fail('Không tìm thấy dữ liệu.',404)}}
function count(owner,type){try{return fs.readdirSync(path.join(ownerDir(owner),type)).filter(x=>/^[a-f0-9]{24}\.json$/.test(x)).length}catch(_){return 0}}
function write(owner,type,id,data){const dest=file(owner,type,id);fs.mkdirSync(path.dirname(dest),{recursive:true});const tmp=dest+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(data),{mode:0o600,flag:'wx'});fs.renameSync(tmp,dest)}finally{try{fs.rmSync(tmp,{force:true})}catch(_){}}}
router.use(express.json({limit:'12mb'}),(req,res,next)=>{res.set('Cache-Control','private, no-store');req.creatorOwner=String(req.user?.userId||(process.env.NODE_ENV!=='production'?'demo_user':''));if(!req.creatorOwner)return res.status(401).json({success:false,error:'Đăng nhập để lưu dự án Creator.'});next()});
function handler(fn){return async(req,res)=>{try{return await fn(req,res)}catch(e){return res.status(e.status||500).json({success:false,error:e.status?e.message:'Không thể xử lý dự án.'})}}}
router.post('/storyboard',handler((req,res)=>{
  const text=String(req.body?.script||'').trim();
  if(text.length<2||text.length>50000)fail('Nội dung cần từ 2 đến 50.000 ký tự.');
  const duration=[15,30,60,120,180].includes(Number(req.body.duration))?Number(req.body.duration):30;
  const marked=animation.matches(req.body.template_id)&&parseDialogue(text).marked;
  const rawChunks=text.split(marked?/\r?\n[ \t]*\r?\n/u:/(?<=[.!?])\s+|\n+/u).map(line=>line.trim()).filter(Boolean);
  const chunks=rawChunks.flatMap(line=>{if(line.length<=5000)return [line];const parts=[];for(let i=0;i<line.length;i+=5000)parts.push(line.slice(i,i+5000).trim());return parts.filter(Boolean)});
  const isPaper=req.body.template_id===paper.TEMPLATE;
  const usesScenes=usesStoryboardRenderer(req.body.template_id);
  const count=Math.min(chunks.length,isPaper?12:paper.MAX_TRAMAI_IMAGES,isPaper?duration:Math.floor(duration/.8));
  const scenes=!isPaper&&!usesScenes?Array.from({length:Math.min(chunks.length,40)},(_,i)=>{
    const sceneCount=Math.min(chunks.length,40),from=Math.floor(i*chunks.length/sceneCount),to=Math.floor((i+1)*chunks.length/sceneCount);
    return {id:'scene-'+(i+1),text:chunks.slice(from,to).join(marked?'\n\n':' '),
      seconds:Math.max(.5,Number((duration/sceneCount).toFixed(1)))}
  }):Array.from({length:count},(_,i)=>{
    const from=Math.floor(i*chunks.length/count),to=Math.floor((i+1)*chunks.length/count);
    const fps=usesScenes?30:12;
    const start=Math.round(i*duration*fps/count),end=Math.round((i+1)*duration*fps/count);
    return {id:'scene-'+(i+1),text:chunks.slice(from,to).join(marked?'\n\n':' '),seconds:(end-start)/fps};
  });
  res.json({success:true,storyboard:normalize({...req.body,duration,scenes}),source:'chia-kich-ban',note:'Chia cảnh từ nội dung đã nhập, không gọi AI.'});
}));
router.post('/projects',handler((req,res)=>{const body=req.body||{},id=body.id||crypto.randomBytes(12).toString('hex'),storyboard=normalize(body.storyboard);let prev=null;if(!body.id&&count(req.creatorOwner,'projects')>=500)fail('Kho dự án đã đầy.',429);if(body.id){prev=read(req.creatorOwner,'projects',id);if(!Number.isInteger(body.revision)||body.revision!==prev.revision)fail('Dự án đã thay đổi. Tải lại trước khi lưu.',409)}let advanced=prev?.advanced||null;if(body.advanced!==undefined){if(body.advanced!==null&&(typeof body.advanced!=='object'||Array.isArray(body.advanced)||JSON.stringify(body.advanced).length>128000))fail('Dữ liệu chỉnh sửa nâng cao không hợp lệ.');advanced=body.advanced}const checkpoints=Array.isArray(prev?.checkpoints)?prev.checkpoints:[];if(body.checkpoint===true)checkpoints.push({createdAt:Date.now(),storyboard});const project={id,revision:(prev?.revision||0)+1,storyboard,advanced,checkpoints:checkpoints.slice(-10),updatedAt:Date.now()};write(req.creatorOwner,'projects',id,project);res.json({success:true,project})}));
router.get('/projects/:id',handler((req,res)=>res.json({success:true,project:read(req.creatorOwner,'projects',req.params.id)})));
const paper=require('../services/creator-paper-export');
const skills=require('../services/creator-skill-templates');
const usesStoryboardRenderer=id=>paper.isTramai(id)||Boolean(skills.get(id))||animation.matches(id);
const {readDB,writeDB,getUser}=require('../data/db');
const planPolicy=require('../services/plan-policy');
const usageLimits=require('../services/usage-limits');
const spending=require('../services/coin-spend-control');
const ledger=require('../services/coin-ledger');
const {createRateLimiter}=require('../services/security');
const storyboardAi=require('../services/creator-storyboard-ai');
const agentVideo=require('../services/claude-video-client');
const agentProtocol=require('../services/claude-video-protocol');
const servicePricing=require('../services/service-pricing');
const requestBilling=require('../services/request-billing');
const aiRateLimit=createRateLimiter({windowMs:60000,max:8});
const rateLimit=createRateLimiter({windowMs:60000,max:8});
const active=new Map();

router.post('/storyboard-ai/quote',aiRateLimit,handler((req,res)=>{
  if(process.env.NODE_ENV==='production'&&!req.user?.userId)fail('Đăng nhập để dùng AI Creator.',401);
  const estimate=storyboardAi.quote(req.body||{});
  res.json({success:true,provider:estimate.provider,model:estimate.model,estimatedCoins:req.user?.userId?estimate.coins:0,maxCoins:req.user?.userId?estimate.coins:0});
}));

router.post('/storyboard-ai',aiRateLimit,async(req,res)=>{
  try {
    if(process.env.NODE_ENV==='production'&&!req.user?.userId)return res.status(401).json({success:false,error:'Đăng nhập để dùng AI Creator.'});
    const estimate=storyboardAi.quote(req.body||{});
    const quotedCoins=req.user?.userId?estimate.coins:0;
    if(req.body?.acceptedCoins!==quotedCoins)return res.status(409).json({success:false,error:'Chi phí AI đã thay đổi. Lấy báo giá lại trước khi tiếp tục.'});
    let db=null;
    if(req.user?.userId){
      db=readDB();
      const user=getUser(db,req.creatorOwner,req.user);
      if(!user)return res.status(401).json({success:false,error:'Tài khoản không hợp lệ.'});
      if(Number(user.balance)<quotedCoins)return res.status(402).json({success:false,error:'Không đủ Coin cho chi phí tối đa của lượt AI này.'});
      const budget=spending.canCharge(db,req.creatorOwner,quotedCoins);
      if(!budget.ok)return res.status(429).json({success:false,error:budget.error});
    }
    const result=await storyboardAi.generate(req.body);
    const coins=req.user?.userId?Number(result.usage?.coins)||quotedCoins:0;
    let newBalance;
    if(db&&coins){
      const charge=ledger.chargeCoin(db,{userId:req.creatorOwner,amount:coins,feature:'creator_ai',type:'charge',sourceId:'storyboard_'+crypto.randomBytes(12).toString('hex'),title:'AI storyboard · Creator',note:`${result.provider} · ${result.model}`});
      if(!charge.ok)return res.status(402).json({success:false,error:charge.error||'Không thể trừ Coin AI.'});
      if(!Array.isArray(db.usage))db.usage=[];
      db.usage.push({id:'creator_storyboard_'+crypto.randomBytes(12).toString('hex'),type:'creator_ai',userId:req.creatorOwner,provider:result.provider,model:result.model,chars:String(req.body?.text||'').length,apiCostUsdEstimate:result.usage?.providerUsd||0,coinCost:coins,status:'done',createdAt:new Date().toISOString()});
      writeDB(db);newBalance=charge.newBalance;
    }
    res.json({success:true,...result,coinCost:coins,...(newBalance===undefined?{}:{newBalance})});
  } catch(error) {
    res.status(error.status||500).json({success:false,error:error.status?error.message:'Không thể lập storyboard bằng AI.'});
  }
});

router.get('/agent-status',handler(async(req,res)=>{
  res.json({success:true,...await agentVideo.status(req.query.templateId)});
}));

function loadRenderInput(req, quote = false) {
  const body=req.body||{};
  const project=read(req.creatorOwner,'projects',body.projectId);
  if(body.revision!==project.revision)fail('Dự án đã thay đổi. Lưu lại trước khi xuất.',409);
  if(typeof body.withVoice!=='boolean')fail('Chọn chế độ giọng đọc trước khi xuất.');
  if(body.engine!==undefined&&body.engine!=='claude-agent')fail('Bộ dựng không hợp lệ.');
  if(body.engine==='claude-agent'&&!agentProtocol.getTemplate(project.storyboard.template_id))fail('Mẫu này không dùng Claude Agent SDK.');
  if(usesStoryboardRenderer(project.storyboard.template_id)){
    const prepared=paper.prepareStoryboard(project.storyboard,body.withVoice,quote?undefined:body.images??null);
    if(body.engine==='claude-agent')prepared.agentTexts=project.storyboard.scenes.map(scene=>scene.text);
    return prepared;
  }
  return paper.prepare(project.storyboard,body.withVoice,body.images,body.fps);
}

function checkBilling(req, prepared, agentCapCoins=0, renderCoins=0) {
  if((!prepared.chars&&!agentCapCoins&&!renderCoins)||!req.user?.userId)return;
  const db=readDB();
  const user=getUser(db,req.creatorOwner,req.user);
  if(!user)fail('Tài khoản không hợp lệ.',401);
  if(prepared.chars){
    const plans=planPolicy.checkTtsQuota(db,req.creatorOwner,user,prepared.chars);
    if(!plans.ok)fail(plans.error,429);
    const limits=usageLimits.checkTts(db,prepared.chars);
    if(!limits.ok)fail(limits.error,429);
  }
  const maximum=prepared.coins+Math.max(0,agentCapCoins)+Math.max(0,renderCoins);
  if(user.balance<maximum)fail(agentCapCoins?'Không đủ Coin cho Claude Agent, giọng đọc và xuất video.':renderCoins?'Không đủ Coin để tạo lời đọc và xuất video.':'Không đủ Coin để tạo lời đọc ElevenLabs.',402);
  const budget=spending.canCharge(db,req.creatorOwner,maximum);
  if(!budget.ok)fail(budget.error,429);
  return db;
}

router.post('/jobs/quote',rateLimit,handler((req,res)=>{
  const prepared=loadRenderInput(req,true);
  const useAgent=req.body?.engine==='claude-agent';
  const maxAgentUsd=useAgent?Number(process.env.QTB_CLAUDE_VIDEO_MAX_USD||1):0;
  const agentCapCoins=useAgent&&req.user?.userId?servicePricing.coinsFromUsd(maxAgentUsd,{min:1}):0;
  const renderQuote=servicePricing.localRenderQuote(prepared.duration);
  const renderCoins=req.user?.userId?renderQuote.coins:0;
  const voiceCoins=req.user?.userId?prepared.coins:0;
  res.json({success:true,chars:prepared.chars,duration:prepared.duration,fps:prepared.props.fps,voiceCoins,renderCoins,agentCapCoins,coins:voiceCoins+renderCoins+agentCapCoins,agentModel:useAgent?(process.env.CLAUDE_MODEL_MID||'claude-sonnet-5-5'):null});
}));

function videoDir(owner,id) {
  return path.join(ownerDir(owner),'media',id);
}

function freshJob(owner,id) {
  const job=read(owner,'jobs',id);
  if(job.status==='running'&&!active.has(id)){
    const output=path.join(videoDir(owner,id),'video.mp4');
    const db=readDB();
    const voiceCharge={userId:owner,feature:'tts',type:'charge',sourceId:'paper_'+id};
    const agentCharge={userId:owner,feature:'creator_agent',type:'charge',sourceId:'agent_'+id};
    const renderCharge={userId:owner,feature:'creator_render',type:'charge',sourceId:'creator_render_'+id};
    const needsAgentCharge=Number(job.agentCoinCap||0)>0;
    const billingComplete=(!job.voiceCoinCost||ledger.hasTransaction(db,voiceCharge))&&(!job.renderCoinCost||ledger.hasTransaction(db,renderCharge))&&(!needsAgentCharge||ledger.hasTransaction(db,agentCharge));
    if(!job.simulation&&fs.existsSync(output)&&billingComplete){
      Object.assign(job,{status:'completed',stage:'done',progress:100,url:'/api/creator/jobs/'+id+'/video'});
      write(owner,'jobs',id,job);
      return job;
    }
    job.status='failed';
    job.stage='failed';
    job.error='Lượt xuất cũ đã dừng. Hãy tạo lượt xuất mới.';
    for(const [charge,coins,title] of [[voiceCharge,job.voiceCoinCost,'Giọng ElevenLabs · Creator Studio'],[agentCharge,job.agentCoinCap,'Claude Agent · Creator'],[renderCharge,job.renderCoinCost,'Creator · Xuất video']]){
      if(Number(coins)>0&&ledger.hasTransaction(db,charge))requestBilling.refund({uid:owner,coins:Number(coins),sourceId:charge.sourceId,feature:charge.feature,title},job.error);
    }
    fs.rmSync(videoDir(owner,id),{recursive:true,force:true});
    write(owner,'jobs',id,job);
  }
  return job;
}

router.post('/jobs',rateLimit,handler(async(req,res)=>{
  if(active.size)fail('Đang xuất một video Creator. Vui lòng thử lại sau.',429);
  const prepared=loadRenderInput(req);
  const useAgent=Boolean(prepared.agentTexts);
  if(useAgent&&process.env.NODE_ENV==='production'&&!req.user?.userId)fail('Đăng nhập để dùng Claude Agent.',401);
  const agentCapUsd=useAgent?Number(process.env.QTB_CLAUDE_VIDEO_MAX_USD||1):0;
  const agentCapCoins=useAgent&&req.user?.userId?servicePricing.coinsFromUsd(agentCapUsd,{min:1}):0;
  const renderQuote=servicePricing.localRenderQuote(prepared.duration);
  const renderCoins=req.user?.userId?renderQuote.coins:0;
  const voiceCoins=req.user?.userId?prepared.coins:0;
  const coins=voiceCoins+renderCoins+agentCapCoins;
  if(req.body.acceptedCoins!==coins)fail('Chi phí đã đổi. Kiểm tra lại trước khi xuất.',409);
  if(useAgent){
    const available=await agentVideo.status(prepared.props.templateId);
    if(!available.ready)fail(available.reason,503);
    if(active.size)fail('Đang xuất một video Creator. Vui lòng thử lại sau.',429);
  }
  try{paper.check(prepared.speech)}catch(error){fail(error.message,503)}
  checkBilling(req,prepared,agentCapCoins,renderCoins);
  const owner=req.creatorOwner;
  if(count(owner,'jobs')>=1000)fail('Kho tác vụ đã đầy.',429);
  const id=crypto.randomBytes(12).toString('hex');
  const dir=videoDir(owner,id);
  const reservations=[];
  const reserve=(amount,feature,title,note,sourceId)=>{
    if(!amount)return null;
    const result=requestBilling.reserve(req,{amount,feature,title,note,sourceId});
    if(!result.ok){for(const item of reservations)requestBilling.refund(item,result.error);fail(result.error,result.status||402)}
    reservations.push(result);return result;
  };
  const voiceBilling=reserve(voiceCoins,'tts','Giọng ElevenLabs · Creator Studio',`${prepared.chars} ký tự · ${prepared.props.templateId}`,'paper_'+id);
  const agentBilling=reserve(agentCapCoins,'creator_agent','Claude Agent · Creator',`Tối đa ${agentCapUsd} USD · ${prepared.props.templateId}`,'agent_'+id);
  const renderBilling=reserve(renderCoins,'creator_render','Creator · Xuất video',`${renderQuote.minutes} phút render máy chủ · ${prepared.props.templateId}`,'creator_render_'+id);
  const job={id,projectId:req.body.projectId,status:'running',stage:prepared.props.qtbImageStoryboard&&prepared.speech.length?'voice':useAgent?'agent':'render',
    engine:useAgent?'claude-agent':prepared.props.qtbCharacterAnimation?'character-25d':'remotion',progress:2,templateId:prepared.props.templateId,coinCost:coins,voiceCoinCost:voiceCoins,renderCoinCost:renderCoins,agentCoinCap:agentCapCoins,agentCoinCost:0,createdAt:Date.now()};
  try{write(owner,'jobs',id,job)}catch(error){for(const item of reservations)requestBilling.refund(item,error.message);throw error}
  const controller=new AbortController();
  active.set(id,controller);
  const timer=setTimeout(()=>controller.abort(Error('Xuất video quá thời gian cho phép.')),30*60*1000);
  timer.unref();
  const set=(value)=>{
    Object.assign(job,value);
    write(owner,'jobs',id,job);
  };
  void (async()=>{
    let committed=false;
    try{
      let agentCostUsd=null;
      const visual=useAgent?async(props,output,signal,progress)=>{const result=await agentVideo.render(props,prepared.agentTexts,output,signal,progress);agentCostUsd=result.providerCostUsd;}:undefined;
      await paper.render(prepared,dir,controller.signal,(stage,progress)=>set({stage,progress}),visual);
      controller.signal.throwIfAborted();
      const agentCoins=useAgent&&req.user?.userId?(agentCostUsd==null?agentCapCoins:Math.min(agentCapCoins,servicePricing.coinsFromUsd(agentCostUsd,{min:1}))):0;
      if(voiceBilling){const settled=requestBilling.settle(voiceBilling,voiceCoins);if(!settled.ok)fail(settled.error||'Không thể chốt Coin giọng đọc.',settled.status||402);voiceBilling.coins=settled.coins}
      if(agentBilling){const settled=requestBilling.settle(agentBilling,agentCoins);if(!settled.ok)fail(settled.error||'Không thể chốt Coin Claude Agent.',settled.status||402);agentBilling.coins=settled.coins}
      if(renderBilling){const settled=requestBilling.settle(renderBilling,renderCoins);if(!settled.ok)fail(settled.error||'Không thể chốt Coin xuất video.',settled.status||402);renderBilling.coins=settled.coins}
      if(req.user?.userId){const db=readDB();if(voiceCoins)usageLimits.recordUsage(db,{id:'paper_'+id,type:'tts',userId:owner,chars:prepared.chars,apiCostUsdEstimate:prepared.estimatedUsd,coinCost:voiceCoins,status:'done',createdAt:new Date().toISOString()});if(agentCoins){if(!Array.isArray(db.usage))db.usage=[];db.usage.push({id:'agent_'+id,type:'creator_ai',userId:owner,provider:'Claude',model:process.env.CLAUDE_MODEL_MID||'claude-sonnet-5-5',apiCostUsdEstimate:agentCostUsd??agentCapUsd,coinCost:agentCoins,status:'done',createdAt:new Date().toISOString()})}writeDB(db)}
      job.voiceCoinCost=voiceCoins;job.agentCoinCost=agentCoins;job.renderCoinCost=renderCoins;job.coinCost=voiceCoins+agentCoins+renderCoins;
      committed=true;
      set({status:'completed',stage:'done',progress:100,url:'/api/creator/jobs/'+id+'/video'});
    }catch(error){
      if(committed)throw error;
      for(const item of reservations)requestBilling.refund(item,error.message);
      fs.rmSync(dir,{recursive:true,force:true});
      const cancelled=controller.signal.aborted&&controller.signal.reason?.name==='AbortError';
      set({status:cancelled?'cancelled':'failed',stage:cancelled?'cancelled':'failed',error:cancelled?'Đã hủy xuất video.':error.message});
    }finally{
      clearTimeout(timer);
      active.delete(id);
    }
  })().catch(error=>console.error('[creator-paper] job state:',error.message));
  res.status(202).json({success:true,job});
}));

router.get('/jobs/:id',handler((req,res)=>res.json({success:true,job:freshJob(req.creatorOwner,req.params.id)})));
router.get('/jobs/:id/video',handler((req,res)=>{
  const job=freshJob(req.creatorOwner,req.params.id);
  const video=path.join(videoDir(req.creatorOwner,job.id),'video.mp4');
  if(job.status!=='completed'||job.simulation||!fs.existsSync(video))fail('Video chưa sẵn sàng.',404);
  if(req.query.download==='1')res.attachment(job.engine==='claude-agent'?'qtb-claude-agent.mp4':job.engine==='character-25d'?'qtb-hoat-hinh-25d.mp4':skills.get(job.templateId)?'qtb-creator.mp4':paper.isTramai(job.templateId)?'qtb-tramai.mp4':'qtb-paper-cut.mp4');
  res.sendFile(video);
}));
router.post('/jobs/:id/cancel',handler((req,res)=>{
  const job=freshJob(req.creatorOwner,req.params.id);
  if(job.status==='running')active.get(job.id)?.abort();
  res.json({success:true,job});
}));

module.exports={router,normalize};
