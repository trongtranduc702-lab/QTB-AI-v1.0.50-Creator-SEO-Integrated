'use strict';
const fs=require('fs'),path=require('path');
const {readDB}=require('../data/db');
const storage=require('../storage');
const staff=require('./staff-access');
function uid(req){return req.user&&req.user.userId?String(req.user.userId):'';}
function staffOk(req){return !!staff.principal(req);}
function creatorOwner(jobId){try{const st=JSON.parse(fs.readFileSync(path.join(storage.DATA_ROOT,'creator-render-jobs',jobId,'status.json'),'utf8'));return String(st.ownerId||'');}catch(_){return '';}}
function downloadOwner(rel){const clean=String(rel||'').replace(/^\/+/,''),parts=clean.split('/').filter(Boolean);if(!parts.length)return {adminOnly:true};const db=readDB();if(parts[0]==='publish'){
  let pubId=''; if(parts[1]?.startsWith('pub_')) pubId=parts[1].replace(/-(?:tiktok-vertical|shorts-vertical|youtube-1080p|square-social)\.zip$/,'');
  const row=(db.publishHistory||[]).find(x=>x.id===pubId); const owner=String(row?.ownerId||creatorOwner(row?.jobId||'')); return owner?{owner}:{adminOnly:true};
}
if(/^qtb-disaster-recovery-/i.test(parts[0]))return {adminOnly:true};
const id=parts[0];const row=(db.downloads||[]).find(x=>String(x.id)===id)||(db.vietsubs||[]).find(x=>String(x.id)===id);return row&&row.userId?{owner:String(row.userId)}:{missing:true};}
function previewOwner(rel){const id=String(rel||'').replace(/^\/+/, '').split('/')[0];if(!id)return '';try{const p=path.join(storage.PREVIEWS_DIR,id,'.owner.json');const d=JSON.parse(fs.readFileSync(p,'utf8'));return String(d.ownerId||'');}catch(_){return '';}}
function outputOwner(rel){const clean=String(rel||'').replace(/^\/+/,''),m=/^video60_job_([a-f0-9]{20})\//i.exec(clean);if(m)return creatorOwner(m[1]);const quick=/^(video60_quick_[a-f0-9]{20})\//i.exec(clean);if(quick){try{return String(JSON.parse(fs.readFileSync(path.join(storage.OUTPUTS_DIR,quick[1],'.owner.json'),'utf8')).ownerId||'')}catch(_){return ''}}return require('./threads-output-access').outputOwner(storage.OUTPUTS_DIR,clean.split('/')[0]);}
function creatorQuickGuard(req,res,next){if(process.env.NODE_ENV!=='production'||!/^\/video60_quick_[a-f0-9]{20}\//i.test(req.path))return next();res.setHeader('Cache-Control','private, no-store');const user=uid(req);if(!user)return res.status(401).end();if(outputOwner(req.path)===user||staffOk(req))return next();return res.status(404).end();}
function accessForUrl(req,url){let p;try{p=decodeURIComponent(new URL(String(url||''),'http://localhost').pathname);}catch(_){return false;}if(process.env.NODE_ENV!=='production')return true;if(staffOk(req))return true;const user=uid(req);if(!user)return false;if(p.startsWith('/downloads/')){const r=downloadOwner(p.slice(11));return !!r.owner&&r.owner===user;}if(p.startsWith('/previews/'))return previewOwner(p.slice(10))===user;if(p.startsWith('/outputs/')){const o=outputOwner(p.slice(9));return !!o&&o===user;}return false;}
function guard(kind){return function(req,res,next){if(process.env.NODE_ENV!=='production')return next();res.setHeader('Cache-Control','private, no-store');if(staffOk(req))return next();const user=uid(req);if(!user)return res.status(401).end();let rel;try{rel=decodeURIComponent(req.path||'');}catch(_){return res.status(400).end();}if(kind==='downloads'){const r=downloadOwner(rel);if(r.owner===user)return next();return res.status(404).end();}if(kind==='previews'){if(previewOwner(rel)===user)return next();return res.status(404).end();}return res.status(404).end();};}
module.exports={downloadOwner,previewOwner,outputOwner,accessForUrl,guard,creatorQuickGuard};
