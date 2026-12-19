'use strict';
const fs=require('fs');
const path=require('path');
const os=require('os');
const crypto=require('crypto');
const {spawnSync}=require('child_process');
const storage=require('../storage');
const ROOT=path.resolve(__dirname,'../..');
const STATE_FILE=path.join(storage.DATA_ROOT,'onboarding-state.json');
const ALLOWED_ENV=new Set(['GEMINI_API_KEY','ELEVENLABS_API_KEY','ELEVENLABS_VOICE_ID','GROQ_API_KEY','STT_API_KEY','OPENAI_API_KEY','RUNWAYML_API_SECRET','RUNWAY_MODEL_ROUTER_CONFIG_ID','RUNWAY_ROUTER_CONFIG_SMART_COST','RUNWAY_ROUTER_CONFIG_BALANCED','RUNWAY_ROUTER_CONFIG_QUALITY','QTB_AI_COST_MULTIPLIER','QTB_AI_MAX_CREDITS_PER_JOB','QTB_BYOK_PLATFORM_FEE_CREDITS']);
function now(){return new Date().toISOString();}
function cmd(name,args=['--version']){const r=spawnSync(name,args,{encoding:'utf8',timeout:8000,shell:process.platform==='win32'});return {ok:r.status===0,detail:String(r.stdout||r.stderr||'').split(/\r?\n/)[0].slice(0,180)};}
function exists(rel){return fs.existsSync(path.join(ROOT,rel));}
function pkgReady(dir){return fs.existsSync(path.join(ROOT,dir,'node_modules')) && fs.existsSync(path.join(ROOT,dir,'package.json'));}
function browser(){const candidates=process.platform==='win32'?[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe']:[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];const hit=candidates.filter(Boolean).find(fs.existsSync);return {ok:!!hit,detail:hit||'Chưa phát hiện Chrome/Edge/Chromium'};}
function disk(){try{if(fs.statfsSync){const s=fs.statfsSync(storage.DATA_ROOT);const free=s.bavail*s.bsize;return {ok:free>1024**3,detail:`Trống ${(free/1024**3).toFixed(1)} GB`,bytesFree:free};}}catch(_){}return {ok:true,detail:'Không đọc được dung lượng trống trên runtime này'};}
function checkJson(file){try{if(!fs.existsSync(file))return {ok:true,detail:'Chưa tạo; hệ thống sẽ tạo khi cần'};JSON.parse(fs.readFileSync(file,'utf8'));return {ok:true,detail:'JSON hợp lệ'};}catch(e){return {ok:false,detail:e.message};}}
function health(){storage.ensureWritableDirs();const ffmpeg=cmd('ffmpeg',['-version']);const ffprobe=cmd('ffprobe',['-version']);const nodeMajor=Number(process.versions.node.split('.')[0]);const checks=[
{id:'node',label:'Node.js',required:true,ok:nodeMajor>=18&&nodeMajor<25,detail:process.version,fix:'Cài Node.js 18–24 LTS.'},
{id:'web_dependencies',label:'Web dependencies',required:true,ok:pkgReady('.'),detail:pkgReady('.')?'Đã cài':'Thiếu node_modules',fix:'Chạy npm ci ở thư mục gốc.'},
{id:'creator_dependencies',label:'Creator / Remotion',required:true,ok:pkgReady('template-engine')&&exists('template-engine/node_modules/@remotion/renderer/package.json'),detail:pkgReady('template-engine')?'Đã cài dependencies':'Thiếu dependencies',fix:'Chạy npm --prefix template-engine ci.'},
{id:'ffmpeg',label:'FFmpeg',required:true,ok:ffmpeg.ok,detail:ffmpeg.detail||'Không tìm thấy',fix:'Cài FFmpeg và thêm vào PATH.'},
{id:'ffprobe',label:'FFprobe',required:true,ok:ffprobe.ok,detail:ffprobe.detail||'Không tìm thấy',fix:'FFprobe thường đi kèm FFmpeg.'},
{id:'browser',label:'Chrome / Edge / Chromium',required:true,...browser(),fix:'Cài Chrome hoặc Edge để Remotion render.'},
{id:'storage',label:'Ổ lưu dữ liệu',required:true,...disk(),fix:'Giải phóng ít nhất 1 GB dung lượng.'},
{id:'database',label:'Database JSON',required:true,...checkJson(storage.DB_FILE),fix:'Dùng Self‑Healing để backup file hỏng và tạo database sạch.'},
{id:'tts',label:'TTS',required:false,ok:!!String(process.env.GEMINI_API_KEY||process.env.ELEVENLABS_API_KEY||'').trim(),detail:String(process.env.ELEVENLABS_API_KEY||'').trim()?'ElevenLabs':String(process.env.GEMINI_API_KEY||'').trim()?'Gemini':'Chưa cấu hình',fix:'Thêm Gemini hoặc ElevenLabs API key.'},
{id:'stt',label:'STT',required:false,ok:!!String(process.env.GROQ_API_KEY||process.env.STT_API_KEY||'').trim(),detail:String(process.env.GROQ_API_KEY||'').trim()?'Groq':String(process.env.STT_API_KEY||'').trim()?'STT fallback':'Chưa cấu hình',fix:'Thêm GROQ_API_KEY hoặc STT_API_KEY.'}
];const required=checks.filter(x=>x.required);return {ok:required.every(x=>x.ok),checks,summary:{passed:checks.filter(x=>x.ok).length,total:checks.length,requiredPassed:required.filter(x=>x.ok).length,requiredTotal:required.length},time:now()};}
function readState(){try{return JSON.parse(fs.readFileSync(STATE_FILE,'utf8'));}catch(_){return {completed:false,steps:{},createdAt:now()};}}
function writeState(next){storage.ensureWritableDirs();const state={...readState(),...next,updatedAt:now()};fs.writeFileSync(STATE_FILE,JSON.stringify(state,null,2));return state;}
function safeEnvValue(v){return String(v||'').trim().replace(/[\r\n]/g,'');}
function updateLocalConfig(values){const entries=Object.entries(values||{}).filter(([k,v])=>ALLOWED_ENV.has(k)&&safeEnvValue(v));if(!entries.length)return {updated:[]};const file=process.env.QTB_ENV_FILE?path.resolve(process.env.QTB_ENV_FILE):path.join(ROOT,'.env');let lines=fs.existsSync(file)?fs.readFileSync(file,'utf8').split(/\r?\n/):[];for(const [key,val0] of entries){const val=safeEnvValue(val0);const safe=/^[A-Za-z0-9_\-.:/+=]+$/.test(val)?val:JSON.stringify(val);const re=new RegExp('^'+key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'=');const i=lines.findIndex(x=>re.test(x));const line=`${key}=${safe}`;if(i>=0)lines[i]=line;else lines.push(line);process.env[key]=val;}fs.writeFileSync(file,lines.join(os.EOL).replace(/(?:\r?\n)*$/,os.EOL),'utf8');return {updated:entries.map(x=>x[0]),restartRecommended:false};}
function repair(opts={}){storage.ensureWritableDirs();const actions=[];for(const dir of [storage.DATA_ROOT,storage.OUTPUTS_DIR,storage.DOWNLOADS_DIR,storage.PREVIEWS_DIR,storage.VIETSUB_JOBS_DIR]){try{fs.mkdirSync(dir,{recursive:true});actions.push({action:'ensure_dir',target:dir,ok:true});}catch(e){actions.push({action:'ensure_dir',target:dir,ok:false,error:e.message});}}
if(fs.existsSync(storage.DB_FILE)){const valid=checkJson(storage.DB_FILE).ok;if(!valid){const backup=storage.DB_FILE+'.broken-'+Date.now();try{fs.copyFileSync(storage.DB_FILE,backup);fs.unlinkSync(storage.DB_FILE);require('../data/db').readDB();actions.push({action:'repair_db',ok:true,backup});}catch(e){actions.push({action:'repair_db',ok:false,error:e.message});}}}
const maxAge=Number(opts.tempMaxAgeHours||24)*3600000;for(const dir of [storage.PREVIEWS_DIR,path.join(storage.DATA_ROOT,'tmp')]){if(!fs.existsSync(dir))continue;for(const name of fs.readdirSync(dir)){const p=path.join(dir,name);try{const st=fs.statSync(p);if(Date.now()-st.mtimeMs>maxAge&&(/^tmp[-_.]/i.test(name)||/\.tmp$/i.test(name))){fs.rmSync(p,{recursive:true,force:true});actions.push({action:'remove_stale_temp',target:p,ok:true});}}catch(_){}}}
return {success:actions.every(x=>x.ok!==false),actions,health:health(),time:now()};}
function diagnostic(){const h=health();return {id:crypto.randomUUID(),generatedAt:now(),version:require('../../package.json').version,platform:{platform:process.platform,arch:process.arch,node:process.version,cpu:os.cpus()?.[0]?.model||'',ramGB:Number((os.totalmem()/1024**3).toFixed(1))},storage:{dataRoot:storage.DATA_ROOT,persistent:storage.USING_PERSISTENT_DATA_DIR},health:h,env:{nodeEnv:process.env.NODE_ENV||'development',dataBackend:process.env.DATA_BACKEND||'json',externalWorker:/^(1|true|yes)$/i.test(String(process.env.QTB_EXTERNAL_WORKER||''))}};}
module.exports={health,repair,diagnostic,readState,writeState,updateLocalConfig,ALLOWED_ENV};
