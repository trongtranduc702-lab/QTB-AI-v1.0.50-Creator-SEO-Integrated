'use strict';
const express=require('express'),path=require('path'),fs=require('fs'),multer=require('multer');
const {createRateLimiter}=require('../services/security');
function createRouter(service=require('../services/threads-projects').getService()){
 const router=express.Router(),incoming=path.join(require('../storage').DATA_ROOT,'threads-project-incoming');fs.mkdirSync(incoming,{recursive:true});
 const uploads=new Set(),limiter=createRateLimiter({windowMs:60000,max:8});
 const upload=multer({dest:incoming,limits:{files:11,fields:1,fieldSize:128*1024,fileSize:50*1024*1024,parts:12},fileFilter(req,file,cb){const ext=path.extname(file.originalname).toLowerCase();cb(null,(file.fieldname==='background'?['.mp4','.mov','.webm']:['.jpg','.jpeg','.png','.webp']).includes(ext))}});
 router.use(['/threads-projects','/threads-jobs'],(req,res,next)=>{
  const owner=String(req.user?.userId||(process.env.NODE_ENV!=='production'?'demo_user':''));res.setHeader('Cache-Control','private, no-store');
  if(!owner)return res.status(401).json({success:false,error:'Đăng nhập để lưu và mở dự án Threads.'});req.threadsOwner=owner;next();
 });
 function error(res,e){return res.status(e.status||500).json({success:false,error:e.status?e.message:'Máy chủ không lưu hoặc xử lý được dữ liệu. Hãy thử lại.'})}
 function route(fn){return(req,res)=>{try{fn(req,res)}catch(e){error(res,e)}}}
 router.get('/threads-projects',route((req,res)=>res.json({success:true,ownerKey:service.ownerKey(req.threadsOwner),projects:service.list(req.threadsOwner)})));
 router.post('/threads-projects', (req,res)=>{
  if(uploads.has(req.threadsOwner)||uploads.size>=2)return res.status(429).json({success:false,error:'Đang lưu tệp khác. Hãy chờ rồi thử lại.'});
  uploads.add(req.threadsOwner);const release=()=>uploads.delete(req.threadsOwner);res.once('close',release);
  upload.fields([{name:'screenshots',maxCount:10},{name:'background',maxCount:1}])(req,res,e=>{
   release();try{if(e)return res.status(400).json({success:false,error:'Không nhận được dự án. Ảnh tối đa 20 MB, nền tối đa 50 MB.'});let data;try{data=JSON.parse(req.body.project||'null')}catch(_){return res.status(400).json({success:false,error:'Dữ liệu dự án không hợp lệ.'})}const project=service.save(req.threadsOwner,data,req.files);res.json({success:true,project})}catch(err){error(res,err)}finally{for(const file of Object.values(req.files||{}).flat())try{fs.rmSync(file.path,{force:true})}catch(_){}}
  });
 });
 router.get('/threads-projects/:id',route((req,res)=>res.json({success:true,project:service.get(req.threadsOwner,req.params.id)})));
 router.delete('/threads-projects/:id',route((req,res)=>res.json({success:true,id:service.remove(req.threadsOwner,req.params.id)})));
 router.get('/threads-projects/:id/asset/:assetId',route((req,res)=>{const f=service.asset(req.threadsOwner,req.params.id,req.params.assetId);res.type(f.mime).sendFile(f.path)}));
 router.get('/threads-projects/:id/audio/:key',route((req,res)=>res.type('audio/mpeg').sendFile(service.audio(req.threadsOwner,req.params.id,req.params.key))));
 router.get('/threads-projects/:id/output/:jobId',route((req,res)=>{res.type('video/mp4');res.setHeader('Content-Disposition','inline; filename="threads-city.mp4"');res.sendFile(service.output(req.threadsOwner,req.params.id,req.params.jobId))}));
 router.get('/threads-jobs/active',route((req,res)=>res.json({success:true,jobs:service.activeJobs(req.threadsOwner)})));
 router.post('/threads-projects/:id/jobs',limiter,express.json({limit:'8kb'}),route((req,res)=>res.status(202).json({success:true,job:service.start(req.threadsOwner,req.params.id,req.body.kind,req.body.revision)})));
 router.get('/threads-jobs/:id',route((req,res)=>res.json({success:true,job:service.job(req.threadsOwner,req.params.id)})));
 router.post('/threads-jobs/:id/cancel',route((req,res)=>res.json({success:true,job:service.cancel(req.threadsOwner,req.params.id)})));
 return router;
}
module.exports={createRouter};
