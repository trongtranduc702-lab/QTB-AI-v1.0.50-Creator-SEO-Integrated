'use strict';
const fs=require('fs'),path=require('path');
function requireProductionUser(req,res,next){
 if(process.env.NODE_ENV==='production' && !['GET','HEAD','OPTIONS'].includes(req.method) && !req.user?.userId)
  return res.status(401).json({success:false,error:'Bạn cần đăng nhập.'});
 next();
}
function outputOwner(outputsDir,folder){
 if(!/^threads_(?:voice_[a-f0-9]{36}|[a-f0-9]{18})$/i.test(folder))return '';
 try{return String(JSON.parse(fs.readFileSync(path.join(outputsDir,folder,'.owner.json'),'utf8')).ownerId||'')}catch(_){return ''}
}
function threadsOutputAccess(outputsDir){return (req,res,next)=>{
 if(process.env.NODE_ENV!=='production')return next();
 let route;try{route=decodeURIComponent(req.path)}catch(_){return res.status(400).end()}
 if(!/^\/outputs\/threads_/i.test(route))return next();
 res.setHeader('Cache-Control','private, no-store');
 if(!req.user?.userId)return res.status(401).end();
 const match=/^\/outputs\/(threads_voice_[a-f0-9]{36}|threads_[a-f0-9]{18})\/(voice-[0-9]\.mp3|theards-city\.mp4)$/i.exec(route);
 if(!match || outputOwner(outputsDir,match[1])!==String(req.user.userId))return res.status(404).end();
 next();
}}
module.exports={requireProductionUser,outputOwner,threadsOutputAccess};
