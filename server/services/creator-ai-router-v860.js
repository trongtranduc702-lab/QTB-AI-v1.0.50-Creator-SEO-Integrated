'use strict';
const crypto=require('crypto');
const {readDB,writeDB,getUser}=require('../data/db');
const coinLedger=require('./coin-ledger');
const planPolicy=require('./plan-policy');
const byok=require('./byok-vault');
const objectStorage=require('./object-storage');
const fs=require('fs');

const RUNWAY_API='https://api.dev.runwayml.com';
const RUNWAY_VERSION=String(process.env.RUNWAY_API_VERSION||'2024-11-06');
const USD_PER_RUNWAY_CREDIT=0.01;
function n(v,d=0){const x=Number(v);return Number.isFinite(x)?x:d;}
function envn(k,d){return n(process.env[k],d);}
function now(){return new Date().toISOString();}
function id(prefix){return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;}
function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
function duration(v){return clamp(Math.round(n(v,5)),1,30);}
function resolution(v){v=String(v||'720p').toLowerCase();return ['480p','720p','1080p'].includes(v)?v:'720p';}
function ratio(v){v=String(v||'9:16');return ['9:16','16:9','1:1','4:3','3:4','3:2','2:3'].includes(v)?v:'9:16';}

// Snapshot from official Runway Dev pricing on 2026-09-08. Env overrides keep this forward-compatible.
const MODELS={
  wan3:{label:'Wan 3',quality:72,speed:82,rates:{'480p':5,'720p':10,'1080p':20},modes:['smart_cost','balanced'],maxSeconds:30},
  gen4_turbo:{label:'Runway Gen-4 Turbo',quality:78,speed:90,rates:{'480p':5,'720p':5,'1080p':5},modes:['smart_cost','balanced'],maxSeconds:10},
  'gen4.5':{label:'Runway Gen-4.5',quality:90,speed:72,rates:{'480p':12,'720p':12,'1080p':12},modes:['balanced','quality'],maxSeconds:10},
  seedance2_5:{label:'Seedance 2.5',quality:94,speed:68,rates:{'480p':20,'720p':30,'1080p':68},modes:['smart_cost','balanced','quality'],maxSeconds:30,minCredits:80}
};
function modelRate(model,res){
  const key=`AI_ROUTER_${String(model).replace(/[^a-z0-9]/gi,'_').toUpperCase()}_${String(res).toUpperCase()}_RUNWAY_CREDITS_PER_SECOND`;
  const base=MODELS[model]?.rates?.[res]; return envn(key,base==null?9999:base);
}
function runwayCredits({model,seconds,resolution:res='720p',referenceVideoSeconds=0}){
  const sec=duration(seconds),r=resolution(res); let credits=modelRate(model,r)*sec;
  if(model==='seedance2_5'&&referenceVideoSeconds>0){ const mult=r==='1080p'?34:r==='720p'?15:10; credits+=mult*clamp(n(referenceVideoSeconds),0,30); }
  if(MODELS[model]?.minCredits) credits=Math.max(credits,MODELS[model].minCredits);
  return Math.ceil(credits);
}
function qtbCreditsFromRunway(rc,{funding='qtb'}={}){
  if(funding==='byok') return Math.max(0,Math.ceil(envn('QTB_BYOK_PLATFORM_FEE_CREDITS',0)));
  const usdVnd=envn('USD_VND_RATE',26000),creditVnd=envn('Q_COIN_VND',100),mult=Math.max(3.5,envn('QTB_AI_COST_MULTIPLIER',3.50));
  return Math.ceil(rc*USD_PER_RUNWAY_CREDIT*usdVnd/creditVnd*mult);
}
function candidateRows(input){
  const mode=['smart_cost','balanced','quality'].includes(input.mode)?input.mode:'smart_cost'; const res=resolution(input.resolution),sec=duration(input.seconds);
  let rows=Object.entries(MODELS).filter(([,m])=>m.modes.includes(mode)&&sec<=m.maxSeconds).map(([model,m])=>{
    const rc=runwayCredits({model,seconds:sec,resolution:res,referenceVideoSeconds:input.referenceVideoSeconds});
    return {model,label:m.label,quality:m.quality,speed:m.speed,runwayCredits:rc,estimatedQtbCredits:qtbCreditsFromRunway(rc,{funding:input.funding}),seconds:sec,resolution:res};
  });
  const allowed=Array.isArray(input.allowedModels)&&input.allowedModels.length?new Set(input.allowedModels):null; if(allowed) rows=rows.filter(x=>allowed.has(x.model));
  if(mode==='quality') rows.sort((a,b)=>b.quality-a.quality||a.runwayCredits-b.runwayCredits);
  else if(mode==='balanced') rows.sort((a,b)=>(b.quality+b.speed)-(a.quality+a.speed)||a.runwayCredits-b.runwayCredits);
  else rows.sort((a,b)=>a.runwayCredits-b.runwayCredits||b.quality-a.quality);
  return rows;
}
function estimate(input={}){
  const funding=input.funding==='byok'?'byok':'qtb'; const rows=candidateRows({...input,funding}); const selected=rows[0]||null;
  return {mode:input.mode||'smart_cost',funding,selected,candidates:rows,pricing:{source:'runway-dev-snapshot',asOf:'2026-09-08',runwayCreditUsd:USD_PER_RUNWAY_CREDIT,qtbCostMultiplier:Math.max(3.5,envn('QTB_AI_COST_MULTIPLIER',3.50))},guard:{maxPerJob:envn('QTB_AI_MAX_CREDITS_PER_JOB',1200)}};
}
function looksLikeVideoNeed(scene){
  const s=JSON.stringify(scene||{}).toLowerCase();
  if(scene?.requiresAiVideo===true||scene?.videoMode==='ai'||scene?.assetType==='ai_video') return true;
  return /(camera|tracking shot|drone|timelapse|slow motion|explosion|crowd moving|running|walking|dance|motion-heavy|chuyển động|bay qua|quay chậm|time-lapse)/i.test(s);
}
function planScenes(scenes=[],opts={}){
  const funding=opts.funding==='byok'?'byok':'qtb', mode=opts.mode||'smart_cost', res=resolution(opts.resolution), ar=ratio(opts.aspectRatio);
  const out=(Array.isArray(scenes)?scenes:[]).map((scene,index)=>{
    const useVideo=looksLikeVideoNeed(scene); if(!useVideo) return {index,kind:'template_motion',reason:'Ảnh/asset + chuyển động template đủ cho cảnh này.',estimatedQtbCredits:0};
    const e=estimate({mode,funding,resolution:res,seconds:n(scene.seconds,opts.defaultSeconds||5),referenceVideoSeconds:0});
    return {index,kind:'ai_video',reason:'Cảnh có chuyển động đáng kể; AI video giúp tự nhiên hơn.',aspectRatio:ar,...e.selected};
  });
  const total=out.reduce((s,x)=>s+n(x.estimatedQtbCredits),0); const aiVideoScenes=out.filter(x=>x.kind==='ai_video').length;
  return {mode,funding,resolution:res,aspectRatio:ar,scenes:out,summary:{sceneCount:out.length,aiVideoScenes,templateMotionScenes:out.length-aiVideoScenes,estimatedQtbCredits:total,savedVsAllVideo:null}};
}
function resolveFunding(db,userId,requested){
  if(requested==='byok'&&byok.get(db,userId,'runway')) return 'byok'; return 'qtb';
}
function budgetOf(user){
  user.aiBudget=user.aiBudget&&typeof user.aiBudget==='object'?user.aiBudget:{};
  return {mode:user.aiBudget.mode||'smart_cost',monthlyLimit:Math.max(0,n(user.aiBudget.monthlyLimit,0)),perJobLimit:Math.max(1,n(user.aiBudget.perJobLimit,envn('QTB_AI_MAX_CREDITS_PER_JOB',1200))),allowPremium:user.aiBudget.allowPremium!==false,preferByok:user.aiBudget.preferByok===true};
}
function monthSpend(db,userId){const d=new Date(),start=new Date(d.getFullYear(),d.getMonth(),1).getTime();return Math.abs((db.coinLedger||[]).filter(x=>x.userId===userId&&x.feature==='ai_router'&&x.delta<0&&new Date(x.createdAt||0).getTime()>=start).reduce((s,x)=>s+n(x.delta),0));}
function budgetSnapshot(db,userId){const u=getUser(db,userId),b=budgetOf(u),spent=monthSpend(db,userId);return {walletCredits:n(u.balance),plan:planPolicy.currentPlan(u),budget:b,spentThisMonth:spent,remainingMonthly:b.monthlyLimit>0?Math.max(0,b.monthlyLimit-spent):null,byok:byok.list(db,userId),router:status(db,userId)};}
function setBudget(db,userId,patch={}){const u=getUser(db,userId),cur=budgetOf(u);u.aiBudget={...cur,mode:['smart_cost','balanced','quality'].includes(patch.mode)?patch.mode:cur.mode,monthlyLimit:clamp(n(patch.monthlyLimit,cur.monthlyLimit),0,1000000),perJobLimit:clamp(n(patch.perJobLimit,cur.perJobLimit),1,1000000),allowPremium:patch.allowPremium==null?cur.allowPremium:!!patch.allowPremium,preferByok:patch.preferByok==null?cur.preferByok:!!patch.preferByok};return budgetOf(u);}
function status(db,userId){
  const serverKey=!!String(process.env.RUNWAYML_API_SECRET||'').trim(); const configs={smart_cost:!!serverRouterConfig('smart_cost'),balanced:!!serverRouterConfig('balanced'),quality:!!serverRouterConfig('quality')}; const hasServer=serverKey&&Object.values(configs).some(Boolean); const userKey=userId?byok.get(db,userId,'runway'):null;
  return {version:'8.60.0',modes:['smart_cost','balanced','quality'],runway:{serverConfigured:hasServer,serverRouterConfigs:configs,byokConfigured:!!userKey,modelRouter:true,models:Object.entries(MODELS).map(([id,m])=>({id,label:m.label,quality:m.quality,maxSeconds:m.maxSeconds}))},byokVault:byok.status()};
}
function serverRouterConfig(mode){
  const key=mode==='quality'?'RUNWAY_ROUTER_CONFIG_QUALITY':mode==='balanced'?'RUNWAY_ROUTER_CONFIG_BALANCED':'RUNWAY_ROUTER_CONFIG_SMART_COST';
  return String(process.env[key]||process.env.RUNWAY_MODEL_ROUTER_CONFIG_ID||'').trim();
}
function runwayAuth(db,userId,funding,mode='smart_cost'){
  if(funding==='byok'){const c=byok.get(db,userId,'runway');if(!c) throw Object.assign(new Error('Chưa có Runway BYOK key.'),{status:400});return {key:c.apiKey,configId:c.configId||'',source:'byok'};}
  return {key:String(process.env.RUNWAYML_API_SECRET||'').trim(),configId:serverRouterConfig(mode),source:'server'};
}
async function runwayRequest(path,{method='GET',key,body}={}){
  const r=await fetch(RUNWAY_API+path,{method,headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','X-Runway-Version':RUNWAY_VERSION},body:body?JSON.stringify(body):undefined});
  const d=await r.json().catch(()=>({})); if(!r.ok) throw Object.assign(new Error(d?.error||d?.message||`Runway HTTP ${r.status}`),{status:r.status}); return d;
}
function extractRunwayCredits(d){
  const candidates=[d?.routing?.estimatedCost?.credits,d?.routing?.estimatedCost,d?.credits,d?.costCredits,d?.realizedCostCredits,d?.metadata?.credits,d?.metadata?.costCredits,d?.metadata?.realizedCostCredits,d?.usage?.credits];
  for(const x of candidates){const v=n(x,-1);if(v>=0)return Math.ceil(v);}
  return null;
}

async function preview(db,userId,input={}){
  const user=getUser(db,userId),b=budgetOf(user),funding=resolveFunding(db,userId,input.funding||(b.preferByok?'byok':'qtb'));
  const e=estimate({...input,mode:input.mode||b.mode,funding});
  if(!e.selected) return {...e,liveDryRun:false,warning:'Không có model local phù hợp cho yêu cầu này.'};
  let auth; try{auth=runwayAuth(db,userId,funding,e.mode);}catch(err){return {...e,liveDryRun:false,warning:err.message};}
  if(!auth.key||!auth.configId) return {...e,liveDryRun:false,warning:funding==='byok'?'BYOK cần API key + Model Router config ID.':'Server chưa cấu hình Runway Model Router.'};
  const refs=[]; if(input.referenceImageUrl) refs.push({uri:String(input.referenceImageUrl),role:'first'});
  const payload={configId:auth.configId,input:{promptText:String(input.prompt||'').slice(0,6000),aspectRatio:ratio(input.aspectRatio),duration:e.selected.seconds}}; if(refs.length)payload.input.referenceImages=refs;
  try{
    const d=await runwayRequest('/v1/generate/video',{method:'POST',key:auth.key,body:{...payload,dryRun:true}});
    const rc=extractRunwayCredits(d)??e.selected.runwayCredits, actualModel=d?.routing?.model||d?.metadata?.model||d?.model||e.selected.model;
    const m=MODELS[actualModel];
    return {...e,liveDryRun:true,selected:{...e.selected,model:actualModel,label:m?.label||actualModel,runwayCredits:rc,estimatedQtbCredits:qtbCreditsFromRunway(rc,{funding})},routing:d?.routing||d?.metadata||null};
  }catch(err){return {...e,liveDryRun:false,warning:'Runway dry-run: '+String(err.message||err)};}
}
async function generate(db,userId,input={}){
  const user=getUser(db,userId),b=budgetOf(user),funding=resolveFunding(db,userId,input.funding||(b.preferByok?'byok':'qtb'));
  const safeRef=(v)=>/^[a-zA-Z0-9_-]{6,100}$/.test(String(v||''))?String(v):'';
  const requestedProjectId=safeRef(input.projectId),requestedWorkspaceId=safeRef(input.workspaceId);
  const linkedShare=requestedProjectId&&requestedWorkspaceId?(db.projectShares||[]).find(x=>x.projectId===requestedProjectId&&x.workspaceId===requestedWorkspaceId):null;
  const memberOk=!!(requestedWorkspaceId&&db.workspaces?.[requestedWorkspaceId]?.members?.[userId]);
  const projectId=linkedShare&&memberOk?requestedProjectId:'',workspaceId=linkedShare&&memberOk?requestedWorkspaceId:'';
  const e=estimate({...input,mode:input.mode||b.mode,funding});
  if(!e.selected) throw Object.assign(new Error('Không có model phù hợp cho yêu cầu này.'),{status:400});
  const auth=runwayAuth(db,userId,funding,e.mode);
  if(!auth.key||!auth.configId) throw Object.assign(new Error(funding==='byok'?'BYOK cần API key + Model Router config ID của Runway.':'Server chưa cấu hình RUNWAYML_API_SECRET + RUNWAY_MODEL_ROUTER_CONFIG_ID.'),{status:503});
  const refs=[]; if(input.referenceImageUrl) refs.push({uri:String(input.referenceImageUrl),role:'first'});
  const payload={configId:auth.configId,input:{promptText:String(input.prompt||'').slice(0,6000),aspectRatio:ratio(input.aspectRatio),duration:e.selected.seconds}};
  if(refs.length) payload.input.referenceImages=refs;

  // Budget safety invariant: a live routed generation must have an official Runway dry-run first.
  // This prevents a stale local price table from undercharging if the router selects a newer/different model.
  const dryRun=await runwayRequest('/v1/generate/video',{method:'POST',key:auth.key,body:{...payload,dryRun:true}});
  const actualRunwayCredits=extractRunwayCredits(dryRun);
  if(actualRunwayCredits==null) throw Object.assign(new Error('Runway dry-run không trả về estimated cost; QTB.AI chặn job để bảo vệ ngân sách.'),{status:503,code:'ROUTER_COST_UNAVAILABLE'});
  const cost=qtbCreditsFromRunway(actualRunwayCredits,{funding});
  if(cost>b.perJobLimit) throw Object.assign(new Error(`Job vượt giới hạn ${b.perJobLimit} QTB Credits/job.`),{status:402,code:'BUDGET_PER_JOB'});
  const spent=monthSpend(db,userId);
  if(b.monthlyLimit>0&&spent+cost>b.monthlyLimit) throw Object.assign(new Error('Job này sẽ vượt ngân sách AI tháng đã đặt.'),{status:402,code:'BUDGET_MONTH'});
  if(funding==='qtb'&&n(user.balance)<cost) throw Object.assign(new Error('Không đủ QTB Credits. Hãy nạp thêm hoặc dùng BYOK.'),{status:402,code:'CREDITS_REQUIRED'});

  const jobId=id('air');
  if(cost>0){
    const charged=coinLedger.chargeCoin(db,{userId,amount:cost,feature:'ai_router',type:'charge',sourceId:jobId,title:'AI B-roll · Smart Router',note:`${e.selected.seconds}s ${e.selected.resolution}`,meta:{funding,estimatedModel:e.selected.model,runwayCredits:actualRunwayCredits,dryRunModel:dryRun?.routing?.model||dryRun?.metadata?.model||dryRun?.model||null,projectId:projectId||undefined,workspaceId:workspaceId||undefined}});
    if(!charged.ok) throw Object.assign(new Error(charged.error||'Không đủ QTB Credits.'),{status:402});
  }
  const row={id:jobId,userId,projectId:projectId||null,workspaceId:workspaceId||null,status:'submitting',funding,mode:e.mode,estimated:{...e.selected,runwayCredits:actualRunwayCredits,estimatedQtbCredits:cost},chargedCredits:cost,prompt:payload.input.promptText,aspectRatio:payload.input.aspectRatio,createdAt:now(),provider:'runway-router',remoteId:null,outputUrl:null,realized:null,dryRunMeta:dryRun?.routing||dryRun?.metadata||null};
  if(!Array.isArray(db.aiRouterJobs)) db.aiRouterJobs=[];
  db.aiRouterJobs.push(row); writeDB(db);
  try{
    const d=await runwayRequest('/v1/generate/video',{method:'POST',key:auth.key,body:payload});
    row.remoteId=d.id||d.taskId||null; row.status='processing'; row.providerResponseMeta=d.metadata||null; writeDB(db);
    return {job:row,wallet:budgetSnapshot(db,userId)};
  }catch(err){
    row.status='failed'; row.error=String(err.message||err); row.completedAt=now();
    if(cost>0){const rf=coinLedger.refundCoin(db,{userId,amount:cost,feature:'ai_router',type:'refund',sourceId:jobId,title:'Hoàn QTB Credits AI Router',note:row.error});row.refunded=!!rf.ok;}
    writeDB(db); throw err;
  }
}
async function persistRunwayOutput(remoteUrl,jobId){
  const url=String(remoteUrl||'');
  if(!/^https:\/\//i.test(url)) return url||null;
  const r=await fetch(url,{redirect:'follow'}); if(!r.ok) throw new Error(`Không lưu được output Runway (HTTP ${r.status}).`);
  const ab=await r.arrayBuffer(); const key=`ai-router/${String(jobId).replace(/[^a-z0-9_-]/gi,'_')}.mp4`; const dest=objectStorage.ensureLocalParent(key);
  fs.writeFileSync(dest,Buffer.from(ab)); return objectStorage.publicUrl(key);
}
async function refresh(db,userId,jobId){
  const row=(db.aiRouterJobs||[]).find(x=>x.id===jobId&&x.userId===userId); if(!row) throw Object.assign(new Error('Không tìm thấy AI Router job.'),{status:404}); if(!row.remoteId||!['processing','submitting'].includes(row.status)) return row;
  const auth=runwayAuth(db,userId,row.funding,row.mode); const d=await runwayRequest(`/v1/tasks/${encodeURIComponent(row.remoteId)}`,{key:auth.key}); const st=String(d.status||'').toUpperCase(); row.remoteStatus=st;
  if(st==='SUCCEEDED'){row.status='done';const remote=Array.isArray(d.output)?d.output[0]||null:d.output||null;row.remoteOutputUrl=remote;try{row.outputUrl=await persistRunwayOutput(remote,row.id);}catch(e){row.outputUrl=remote;row.outputPersistenceWarning=e.message;}row.completedAt=now();row.realized=d.metadata||d.usage||null;}
  else if(st==='FAILED'||st==='CANCELED'){row.status='failed';row.error=d.failure||d.failureCode||st;row.completedAt=now();if(row.chargedCredits>0&&!row.refunded){const rf=coinLedger.refundCoin(db,{userId,amount:row.chargedCredits,feature:'ai_router',type:'refund',sourceId:row.id,title:'Hoàn QTB Credits AI Router',note:String(row.error)});row.refunded=!!rf.ok;}}
  else row.status='processing'; writeDB(db); return row;
}
module.exports={MODELS,estimate,preview,planScenes,budgetSnapshot,setBudget,status,generate,refresh,runwayCredits,qtbCreditsFromRunway};
