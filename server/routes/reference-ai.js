'use strict';
const express=require('express');
const {createRateLimiter}=require('../services/security');
function createRouter(service=require('../services/reference-ai').getService()){
 const router=express.Router(),limiter=createRateLimiter({windowMs:60000,max:10});
 router.use('/reference-ai',(req,res,next)=>{res.setHeader('Cache-Control','private, no-store');const owner=String(req.user?.userId||(process.env.NODE_ENV!=='production'?'demo_user':''));if(!owner)return res.status(401).json({success:false,error:'Đăng nhập để dùng AI video mẫu.'});req.referenceAiOwner=owner;next()});
 const handler=fn=>(req,res)=>{try{fn(req,res)}catch(e){res.status(e.status||500).json({success:false,error:e.status?e.message:'Không xử lý được lượt AI. Hãy kiểm tra trạng thái rồi thử lại.'})}};
 router.post('/reference-ai/quote',limiter,express.json({limit:'32kb'}),handler((req,res)=>res.json({success:true,...service.quote(req.referenceAiOwner,String(req.body.referenceId||''),req.body)})));
 router.post('/reference-ai/:id/start',limiter,express.json({limit:'8kb'}),handler((req,res)=>res.status(202).json({success:true,job:service.start(req.referenceAiOwner,req.params.id,req.body.acceptedCoins)})));
 router.get('/reference-ai',handler((req,res)=>res.json({success:true,job:service.latest(req.referenceAiOwner,String(req.query.referenceId||''))})));
 router.get('/reference-ai/:id',handler((req,res)=>res.json({success:true,job:service.get(req.referenceAiOwner,req.params.id)})));
 router.post('/reference-ai/:id/cancel',handler((req,res)=>res.json({success:true,job:service.cancel(req.referenceAiOwner,req.params.id)})));
 return router;
}
module.exports={createRouter};
