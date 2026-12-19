'use strict';
// Progress travels over the request that owns the work, never a public job ID.
function reply(req,res){
 const streaming=req.query?.stream==='1';
 function write(value){
  if(res.destroyed||res.writableEnded)return;
  if(!res.headersSent){res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Accel-Buffering','no');res.flushHeaders?.()}
  res.write(JSON.stringify(value)+'\n');
 }
 return {
  progress(data){if(streaming)write({type:'progress',...data})},
  success(data){if(streaming){write({type:'result',data});if(!res.destroyed&&!res.writableEnded)res.end()}else res.json(data)},
  error(error){const message=String(error?.message||error||'Không hoàn tất được tác vụ.');if(res.destroyed||res.writableEnded)return;if(streaming&&res.headersSent){write({type:'error',error:message});res.end()}else res.status(400).json({success:false,error:message})}
 };
}
module.exports={reply};
