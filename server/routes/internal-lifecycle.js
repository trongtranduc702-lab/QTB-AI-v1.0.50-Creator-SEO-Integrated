'use strict';
const express=require('express');
const crypto=require('crypto');
const lifecycle=require('../services/lifecycle-manager');
const ops=require('../services/operational-monitor');
const router=express.Router();
function tokens(){ return [process.env.QTB_DEPLOY_TOKEN,process.env.QTB_DEPLOY_TOKEN_PREVIOUS].map(v=>String(v||'').trim()).filter(Boolean); }
function safeEqual(a,b){ const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||'')); return x.length===y.length && crypto.timingSafeEqual(x,y); }
function auth(req,res,next){ const supplied=String(req.headers['x-qtb-deploy-token']||''); if(!tokens().some(t=>safeEqual(supplied,t))) return res.status(401).json({success:false,error:'Unauthorized deploy request.'}); res.setHeader('Cache-Control','no-store'); next(); }
router.use(auth);
router.get('/status',(req,res)=>res.json({success:true,...lifecycle.status()}));
router.post('/drain',(req,res)=>{ const state=lifecycle.beginDrain(req.body?.reason||'rolling-deploy'); try{ops.audit('deploy_drain',{actor:'deploy-token',target:process.env.QTB_NODE_ROLE||'all',note:state.drainReason});}catch(_){} res.json({success:true,...state}); });
module.exports=router;
