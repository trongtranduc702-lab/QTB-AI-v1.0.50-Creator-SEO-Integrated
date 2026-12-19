'use strict';
const fs=require('fs'),path=require('path');
function creatorOutputAccess(dataRoot){
 return (req,res,next)=>{
  let route;try{route=decodeURIComponent(req.path)}catch(_){return res.status(400).end()}
  if(!route.toLowerCase().includes('video60_job_'))return next();
  res.setHeader('Cache-Control','private, no-store');
  const match=/^\/outputs\/video60_job_([a-f0-9]{20})\/(output\.mp4|captions\.srt)$/i.exec(route);
  if(!match)return res.status(404).end();
  const uid=req.user?.userId;
  if(!uid)return res.status(401).end();
  let status;try{status=JSON.parse(fs.readFileSync(path.join(dataRoot,'creator-render-jobs',match[1],'status.json'),'utf8'))}catch(_){return res.status(404).end()}
  if(!status.ownerId||String(status.ownerId)!==String(uid))return res.status(404).end();
  return next();
 };
}
module.exports={creatorOutputAccess};
