'use strict';
const crypto=require('crypto');
const {readDB,writeDB}=require('../data/db');
const workspace=require('./workspace-platform');

const FORBIDDEN_KEY=/(?:api.?key|authorization|cookie|secret|password|passwd|token|prompt|transcript|content|source(?:text|url)?|article|script|body|messageText|voiceText)/i;
const MAX_EVENTS=20000, MAX_CRASH=5000;
function now(){return new Date().toISOString();}
function id(p){return `${p}_${crypto.randomBytes(9).toString('hex')}`;}
function clean(v,n=240){return String(v??'').replace(/[\r\n\t]/g,' ').trim().slice(0,n);}
function ensure(db){for(const k of ['telemetryPrefs','telemetryEvents','crashReports','performanceSamples'])if(!Array.isArray(db[k]))db[k]=[];return db;}
function defaultPrefs(userId){return {userId,enabled:false,crash:true,performance:true,product:false,updatedAt:now()};}
function prefs(userId){const db=ensure(readDB());let row=db.telemetryPrefs.find(x=>x.userId===userId);if(!row){row=defaultPrefs(userId);db.telemetryPrefs.push(row);writeDB(db);}return {...row};}
function updatePrefs(userId,patch={}){const db=ensure(readDB());let row=db.telemetryPrefs.find(x=>x.userId===userId);if(!row){row=defaultPrefs(userId);db.telemetryPrefs.push(row);}for(const k of ['enabled','crash','performance','product'])if(patch[k]!==undefined)row[k]=!!patch[k];row.updatedAt=now();writeDB(db);return {...row};}
function categoryAllowed(p,category){if(!p.enabled)return false;if(category==='crash')return p.crash!==false;if(category==='performance')return p.performance!==false;if(category==='product')return p.product===true;return false;}
function sanitize(value,depth=0){
  if(depth>4)return '[max-depth]';
  if(value===null||value===undefined)return value;
  if(typeof value==='boolean')return value;
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  if(typeof value==='string')return clean(value,240);
  if(Array.isArray(value))return value.slice(0,20).map(x=>sanitize(x,depth+1));
  if(typeof value==='object'){
    const out={};let count=0;
    for(const [k,v] of Object.entries(value)){
      if(count++>=30)break;
      if(FORBIDDEN_KEY.test(k)){out[k]='[redacted]';continue;}
      out[clean(k,80)]=sanitize(v,depth+1);
    }
    return out;
  }
  return clean(value,120);
}
function record(userId,category,name,meta={}){const db=ensure(readDB());const p=db.telemetryPrefs.find(x=>x.userId===userId)||defaultPrefs(userId);if(!categoryAllowed(p,category))return {accepted:false,reason:'opt_out'};const row={id:id('tel'),userId,category,name:clean(name,100)||'event',meta:sanitize(meta),at:now(),release:require('../../package.json').version};db.telemetryEvents.unshift(row);if(db.telemetryEvents.length>MAX_EVENTS)db.telemetryEvents.length=MAX_EVENTS;writeDB(db);return {accepted:true,id:row.id};}
function safeStack(stack){return String(stack||'').split(/\r?\n/).slice(0,8).map(line=>line.replace(/(?:[A-Za-z]:)?[\\/](?:Users|home)[\\/][^\\/\s]+/ig,'/<user>').slice(0,300)).join('\n');}
function captureServerCrash(userId,err,req,status=500){if(!userId)return {accepted:false,reason:'anonymous'};const db=ensure(readDB());const p=db.telemetryPrefs.find(x=>x.userId===userId)||defaultPrefs(userId);if(!categoryAllowed(p,'crash'))return {accepted:false,reason:'opt_out'};const message=clean(err?.message||'Server error',240);const stack=safeStack(err?.stack);const fingerprint=crypto.createHash('sha256').update(message+'\n'+stack.split('\n').slice(0,2).join('\n')).digest('hex').slice(0,24);const row={id:id('crash'),userId,fingerprint,message,stack,status:Number(status)||500,request:{method:clean(req?.method,12),path:clean(req?.path||req?.originalUrl,240),requestId:clean(req?.requestId,100)},release:require('../../package.json').version,at:now()};db.crashReports.unshift(row);if(db.crashReports.length>MAX_CRASH)db.crashReports.length=MAX_CRASH;writeDB(db);return {accepted:true,id:row.id,fingerprint};}
function captureClientCrash(userId,input={}){const err=new Error(clean(input.name||'ClientError',80)+': '+clean(input.error||input.message||'Client crash',240));err.stack=safeStack(input.stack);return captureServerCrash(userId,err,{method:'CLIENT',path:clean(input.route||'',240),requestId:''},0);}
function mine(userId,limit=100){const db=ensure(readDB());const n=Math.max(1,Math.min(500,Number(limit)||100));return {prefs:prefs(userId),events:db.telemetryEvents.filter(x=>x.userId===userId).slice(0,n),crashes:db.crashReports.filter(x=>x.userId===userId).slice(0,n)};}
function workspaceSummary(userId,workspaceId,days=30){const db=ensure(readDB());const {ws}=workspace.assertRole(db,workspaceId,userId,'admin');const members=new Set(Object.keys(ws.members||{}));const since=Date.now()-Math.max(1,Math.min(365,Number(days)||30))*86400000;const ev=db.telemetryEvents.filter(x=>members.has(x.userId)&&Date.parse(x.at)>=since);const cr=db.crashReports.filter(x=>members.has(x.userId)&&Date.parse(x.at)>=since);const opted=[...members].filter(uid=>(db.telemetryPrefs.find(x=>x.userId===uid)||{}).enabled).length;const byFingerprint={};for(const r of cr)byFingerprint[r.fingerprint]=(byFingerprint[r.fingerprint]||0)+1;return {workspaceId,members:members.size,optedIn:opted,events:ev.length,crashes:cr.length,topCrashes:Object.entries(byFingerprint).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([fingerprint,count])=>({fingerprint,count}))};}
function privacySpec(){return {schema:'qtb.telemetry-privacy/v1',default:'off',optInRequired:true,collects:['release version','event category/name','coarse performance metadata when enabled','sanitized crash fingerprint/stack when enabled'],neverCollects:['project content','prompts','transcripts','source article text','API keys','authorization headers','cookies','passwords','tokens'],retention:{events:'local database capped at 20,000 rows',crashes:'local database capped at 5,000 rows'},controls:['per-user enable/disable','separate crash/performance/product toggles']};}
module.exports={prefs,updatePrefs,record,captureServerCrash,captureClientCrash,mine,workspaceSummary,privacySpec,sanitize,FORBIDDEN_KEY};
