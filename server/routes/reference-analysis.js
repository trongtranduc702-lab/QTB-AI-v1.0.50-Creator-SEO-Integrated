'use strict';
const express=require('express'),fs=require('fs'),path=require('path'),multer=require('multer');
const {DATA_ROOT}=require('../storage');
const {validateUploadedFile}=require('../services/upload-security');
const {createRateLimiter}=require('../services/security');
const analysis=require('../services/reference-analysis');
function createRouter(service=analysis.getService()){
  const router=express.Router(),incoming=path.join(DATA_ROOT,'reference-incoming');fs.mkdirSync(incoming,{recursive:true});
  const upload=multer({dest:incoming,limits:{fileSize:analysis.MAX_BYTES,files:1,fields:0,parts:1},fileFilter(req,file,cb){cb(null,['.mp4','.mov','.webm'].includes(path.extname(file.originalname).toLowerCase()))}});
  const uploading=new Set();
  const limiter=createRateLimiter({windowMs:60000,max:6});
  const clean=req=>{try{if(req.file?.path)fs.rmSync(req.file.path,{force:true})}catch(_){console.warn('[reference] Không dọn được tệp upload tạm.')}};
  router.use(['/reference-jobs','/reference-status'],(req,res,next)=>{
    res.setHeader('Cache-Control','private, no-store');
    const owner=String(req.user?.userId||(process.env.NODE_ENV!=='production'?'demo_user':''));
    if(!owner)return res.status(401).json({success:false,error:'Bạn cần đăng nhập để phân tích video mẫu.'});
    req.referenceOwner=owner;next();
  });
  router.get('/reference-status',(req,res)=>res.json({success:true,maxBytes:analysis.MAX_BYTES,maxSeconds:analysis.MAX_SECONDS,maxScenes:18,retentionHours:24,paidAI:false}));
  router.get('/reference-jobs',(req,res)=>res.json({success:true,jobs:service.list(req.referenceOwner)}));
  router.post('/reference-jobs',limiter,(req,res)=>{
    if(uploading.size>=2||uploading.has(req.referenceOwner)||service.list(req.referenceOwner).some(job=>['queued','running','cancelling'].includes(job.status)))return res.status(429).json({success:false,error:'Đã có video đang tải hoặc xử lý. Hãy chờ rồi thử lại.'});
    uploading.add(req.referenceOwner);const release=()=>uploading.delete(req.referenceOwner);res.once('close',release);
    upload.single('referenceVideo')(req,res,error=>{
      release();
      if(error){clean(req);return res.status(400).json({success:false,error:error.code==='LIMIT_FILE_SIZE'?'Video mẫu tối đa 80 MB.':'Chỉ gửi một video MP4, MOV hoặc WEBM.'})}
      try{
        if(!req.file||!validateUploadedFile(req.file,['video']))return res.status(400).json({success:false,error:'Chọn video MP4, MOV hoặc WEBM hợp lệ.'});
        const job=service.submit(req.referenceOwner,req.file);return res.status(202).json({success:true,job});
      }catch(error){return res.status(error.code?503:429).json({success:false,error:error.code?'Không lưu được video trên máy chủ. Hãy thử lại sau.':error.message||'Chưa thể nhận thêm tác vụ.'})}
      finally{clean(req)}
    });
  });
  router.get('/reference-jobs/:id/frame/:index',(req,res)=>{
    const file=service.frame(req.params.id,req.params.index,req.referenceOwner);
    if(!file)return res.status(404).end();res.type('jpg');res.sendFile(file);
  });
  router.get('/reference-jobs/:id',(req,res)=>{
    const job=service.get(req.params.id,req.referenceOwner);
    if(!job)return res.status(404).json({success:false,error:'Không tìm thấy báo cáo hoặc báo cáo đã hết hạn.'});
    res.json({success:true,job});
  });
  router.post('/reference-jobs/:id/cancel',(req,res)=>{
    const job=service.cancel(req.params.id,req.referenceOwner);
    if(!job)return res.status(404).json({success:false,error:'Không tìm thấy tác vụ.'});res.json({success:true,job});
  });
  return router;
}
module.exports={createRouter};
