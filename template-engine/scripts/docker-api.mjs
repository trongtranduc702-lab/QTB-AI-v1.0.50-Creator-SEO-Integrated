import http from 'node:http';
import path from 'node:path';
import {openRenderDb,event} from './render-db.mjs';
import {safeId,ensureInside} from './lib/infra-common.mjs';

const port=Math.max(1,Math.min(65535,Number(process.env.PORT??3000)));
const host=process.env.HOST??'0.0.0.0';
const apiToken=String(process.env.QTB_API_TOKEN??'').trim();
const corsOrigin=String(process.env.QTB_CORS_ORIGIN??'').trim();
const renderOutputRoot=path.resolve(process.env.QTB_RENDER_OUTPUT_DIR??'videos/render/output');
const maxBodyBytes=Math.max(1024,Number(process.env.QTB_API_MAX_BODY_BYTES??65536));
const windowMs=Math.max(1000,Number(process.env.QTB_API_RATE_WINDOW_MS??60000));
const maxRequests=Math.max(1,Number(process.env.QTB_API_RATE_MAX??120));
const allowInsecure=String(process.env.QTB_ALLOW_INSECURE_LOCAL??'false').toLowerCase()==='true';

if(!apiToken&&!allowInsecure){
  console.error('QTB_API_TOKEN is required. Set QTB_ALLOW_INSECURE_LOCAL=true only for isolated local development.');
  process.exit(1);
}

const rate=new Map();
const now=()=>Date.now();
function securityHeaders(res){
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cache-Control','no-store');
  if(corsOrigin) res.setHeader('Access-Control-Allow-Origin',corsOrigin);
}
function json(res,status,data){securityHeaders(res);res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(data));}
function auth(req){if(allowInsecure&&!apiToken)return true;const h=String(req.headers.authorization??'');return h===`Bearer ${apiToken}`;}
function checkRate(req){const ip=req.socket.remoteAddress??'unknown';const t=now();const entry=rate.get(ip);if(!entry||t-entry.start>=windowMs){rate.set(ip,{start:t,count:1});return true}entry.count++;return entry.count<=maxRequests;}
async function readJson(req){let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>maxBodyBytes)throw Object.assign(new Error('Request body too large'),{statusCode:413});chunks.push(chunk)}if(!chunks.length)return {};try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw Object.assign(new Error('Invalid JSON'),{statusCode:400})}}
function safeOutputName(v){const name=String(v??'video.mp4');if(!/^[A-Za-z0-9_.-]{1,160}$/.test(name)||name.startsWith('.')||!name.toLowerCase().endsWith('.mp4'))throw Object.assign(new Error('Invalid outputName; use a simple .mp4 filename'),{statusCode:400});return name;}
function renderPublic(row){if(!row)return null;return {id:row.id,compositionId:row.composition_id,status:row.status,attempts:row.attempts,maxAttempts:row.max_attempts,createdAt:row.created_at,startedAt:row.started_at,finishedAt:row.finished_at,error:row.error??null};}
function getDb(){return openRenderDb().db;}

const server=http.createServer(async(req,res)=>{
  try{
    if(!checkRate(req))return json(res,429,{ok:false,error:'rate_limited'});
    if(req.method==='OPTIONS'&&corsOrigin){securityHeaders(res);res.setHeader('Access-Control-Allow-Methods','GET,POST,DELETE,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type');res.statusCode=204;return res.end();}
    const url=new URL(req.url??'/',`http://${req.headers.host??'localhost'}`);
    if(req.method==='GET'&&url.pathname==='/health')return json(res,200,{ok:true,service:'qtb-creator-api',version:'2.95.0'});
    if(!auth(req))return json(res,401,{ok:false,error:'unauthorized'});

    if(req.method==='GET'&&url.pathname==='/v1/runtime'){
      const db=getDb();
      const counts=Object.fromEntries(db.prepare('SELECT status,COUNT(*) AS n FROM render_jobs GROUP BY status').all().map(r=>[r.status,Number(r.n)]));
      const hb=db.prepare('SELECT worker_id,updated_at FROM worker_heartbeats ORDER BY updated_at DESC LIMIT 1').get();
      db.close();
      return json(res,200,{ok:true,renderJobs:counts,worker:hb?{id:hb.worker_id,lastHeartbeatAt:hb.updated_at,ageMs:now()-Number(hb.updated_at)}:null});
    }

    if(req.method==='POST'&&url.pathname==='/v1/renders'){
      const body=await readJson(req);const compositionId=String(body.compositionId??'Video');
      if(!safeId(compositionId))return json(res,400,{ok:false,error:'invalid_composition_id'});
      const outputName=safeOutputName(body.outputName);const outputPath=ensureInside(renderOutputRoot,path.join(renderOutputRoot,outputName));
      const maxAttempts=Math.max(1,Math.min(10,Number(body.maxAttempts??process.env.QTB_RENDER_MAX_ATTEMPTS??3)));
      const id=`render-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;const db=getDb();
      db.prepare('INSERT INTO render_jobs(id,composition_id,output_path,input_props_path,codec,status,attempts,max_attempts,next_attempt_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,compositionId,outputPath,null,'h264','queued',0,maxAttempts,0,now());
      event(db,{jobId:id,event:'queued-via-api'});const row=db.prepare('SELECT * FROM render_jobs WHERE id=?').get(id);db.close();
      return json(res,202,{ok:true,render:renderPublic(row)});
    }

    if(req.method==='GET'&&url.pathname==='/v1/renders'){
      const limit=Math.max(1,Math.min(100,Number(url.searchParams.get('limit')??25)));const db=getDb();
      const rows=db.prepare('SELECT * FROM render_jobs ORDER BY created_at DESC LIMIT ?').all(limit);db.close();
      return json(res,200,{ok:true,renders:rows.map(renderPublic)});
    }

    const match=url.pathname.match(/^\/v1\/renders\/([A-Za-z0-9_.-]+)$/);
    if(match&&req.method==='GET'){
      const db=getDb();const row=db.prepare('SELECT * FROM render_jobs WHERE id=?').get(match[1]);db.close();
      return row?json(res,200,{ok:true,render:renderPublic(row)}):json(res,404,{ok:false,error:'render_not_found'});
    }
    if(match&&req.method==='DELETE'){
      const db=getDb();const row=db.prepare('SELECT * FROM render_jobs WHERE id=?').get(match[1]);
      if(!row){db.close();return json(res,404,{ok:false,error:'render_not_found'});}if(row.status==='running'){db.close();return json(res,409,{ok:false,error:'running_render_cannot_be_cancelled'});}
      if(['completed','failed','cancelled'].includes(row.status)){db.close();return json(res,409,{ok:false,error:`render_already_${row.status}`});}
      db.prepare("UPDATE render_jobs SET status='cancelled',finished_at=? WHERE id=?").run(now(),match[1]);event(db,{jobId:match[1],event:'cancelled-via-api'});const updated=db.prepare('SELECT * FROM render_jobs WHERE id=?').get(match[1]);db.close();
      return json(res,200,{ok:true,render:renderPublic(updated)});
    }

    return json(res,404,{ok:false,error:'not_found'});
  }catch(err){const status=Number(err?.statusCode)||500;console.error(err);return json(res,status,{ok:false,error:status===500?'internal_error':String(err.message||err)});}
});

server.listen(port,host,()=>console.log(`QTB Creator API listening on http://${host}:${port}`));
