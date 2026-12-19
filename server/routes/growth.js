const express=require('express');
const {readDB,writeDB,getUser}=require('../data/db');
const {getPackage}=require('../services/topup-packages');
const growth=require('../services/growth-lifecycle');
const router=express.Router();

function resolveUserId(req,requested){ if(req.user&&req.user.userId) return req.user.userId; return process.env.NODE_ENV==='production'?null:String(requested||'').trim(); }

router.get('/:userId', (req,res)=>{
  const userId=resolveUserId(req,req.params.userId); if(!userId) return res.status(401).json({success:false,error:'Vui lòng đăng nhập.'});
  const db=readDB(), user=getUser(db,userId); const created=growth.expiryNotifications(db); if(created) writeDB(db);
  res.json({success:true,...growth.lifecycleSnapshot(db,userId,user)});
});

router.post('/:userId/trial',(req,res)=>{
  const userId=resolveUserId(req,req.params.userId); if(!userId) return res.status(401).json({success:false,error:'Vui lòng đăng nhập.'});
  const db=readDB(), user=getUser(db,userId); const out=growth.startTrial(db,userId,user,process.env.TRIAL_PLAN_ID||'creator');
  if(!out.ok) return res.status(400).json({success:false,error:out.error}); writeDB(db); res.json({success:true,...out});
});

router.post('/:userId/plan-change',(req,res)=>{
  const userId=resolveUserId(req,req.params.userId); if(!userId) return res.status(401).json({success:false,error:'Vui lòng đăng nhập.'});
  const db=readDB(), user=getUser(db,userId); const out=growth.requestPlanChange(db,userId,user,String(req.body&&req.body.planId||''));
  if(!out.ok) return res.status(400).json({success:false,error:out.error}); writeDB(db); res.json({success:true,...out});
});

router.post('/:userId/coupon/quote',(req,res)=>{
  const userId=resolveUserId(req,req.params.userId); if(!userId) return res.status(401).json({success:false,error:'Vui lòng đăng nhập.'});
  const pkg=getPackage(req.body&&req.body.packageId); if(!pkg) return res.status(400).json({success:false,error:'Gói không hợp lệ.'});
  const db=readDB(), user=getUser(db,userId); const proration=growth.subscriptionProration(user,pkg); if(!proration.ok) return res.status(400).json({success:false,error:proration.error});
  const out=growth.quoteCoupon(db,userId,req.body&&req.body.code,{...pkg,amount:proration.finalAmount}); res.status(out.ok?200:400).json({success:!!out.ok,...out,proration});
});

module.exports=router;
