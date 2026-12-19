'use strict';
const fs=require('fs'); const path=require('path'); const storage=require('../storage');
const FILE=path.join(storage.DATA_ROOT,'maintenance.json');
function state(){ try{const x=JSON.parse(fs.readFileSync(FILE,'utf8'));return {enabled:!!x.enabled,message:String(x.message||'Hệ thống đang bảo trì. Vui lòng quay lại sau.').slice(0,240),updatedAt:x.updatedAt||null};}catch(_){return {enabled:false,message:'Hệ thống đang bảo trì. Vui lòng quay lại sau.',updatedAt:null};} }
function setState(enabled,message){ storage.ensureWritableDirs(); const next={enabled:!!enabled,message:String(message||'Hệ thống đang bảo trì. Vui lòng quay lại sau.').slice(0,240),updatedAt:new Date().toISOString()}; const tmp=FILE+'.tmp'; fs.writeFileSync(tmp,JSON.stringify(next,null,2)); fs.renameSync(tmp,FILE); return next; }
function middleware(req,res,next){ const s=state(); if(!s.enabled) return next(); const p=String(req.path||'');
  if(p==='/healthz'||p==='/api/health'||(p==='/admin.html'||p==='/admin'||p==='/admin/'||p==='/admin-login.html'||p==='/admin-login')||p==='/maintenance.html'||p.startsWith('/api/admin')||p.startsWith('/api/sepay')||p.startsWith('/js/')||p.startsWith('/css/')||p.startsWith('/images/')||p.startsWith('/icons/')||p==='/manifest.webmanifest'||p==='/sw.js') return next();
  res.set('Retry-After','300'); res.set('Cache-Control','no-store');
  if(p.startsWith('/api/')||p.startsWith('/auth/')) return res.status(503).json({success:false,maintenance:true,error:s.message});
  if(req.method==='GET' && (req.accepts('html')||p.endsWith('.html')||p==='/')) return res.status(503).sendFile(path.join(storage.PUBLIC_DIR,'maintenance.html'));
  return res.status(503).type('text').send(s.message);
}
module.exports={FILE,state,setState,middleware};
