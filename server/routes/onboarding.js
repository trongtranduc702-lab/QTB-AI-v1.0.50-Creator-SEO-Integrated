'use strict';
const express=require('express');
const care=require('../services/system-care');
const sessions=require('./admin-sessions');
const router=express.Router();
function isLocal(req){const ip=String(req.ip||req.socket?.remoteAddress||'');return /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip);}
function isAdmin(req){const a=String(req.headers.authorization||'');const t=a.startsWith('Bearer ')?a.slice(7):'';const p=t?sessions.get(t):null;return !!p&&p.role==='admin';}
function canRepair(req){return process.env.NODE_ENV!=='production'&&isLocal(req)||isAdmin(req);}
router.get('/status',(req,res)=>res.json({success:true,state:care.readState(),health:care.health()}));
router.post('/state',(req,res)=>{const patch=req.body&&typeof req.body==='object'?req.body:{};res.json({success:true,state:care.writeState({completed:!!patch.completed,steps:patch.steps&&typeof patch.steps==='object'?patch.steps:undefined,lastStep:patch.lastStep||undefined})});});
router.post('/config',(req,res)=>{if(!canRepair(req))return res.status(403).json({success:false,error:'Chỉ admin hoặc máy local mới được cập nhật cấu hình.'});try{return res.json({success:true,...care.updateLocalConfig(req.body?.values||{})});}catch(e){return res.status(500).json({success:false,error:e.message});}});
router.post('/repair',(req,res)=>{if(!canRepair(req))return res.status(403).json({success:false,error:'Self-Healing chỉ chạy trên máy local hoặc phiên admin.'});try{return res.json(care.repair(req.body||{}));}catch(e){return res.status(500).json({success:false,error:e.message});}});
router.get('/diagnostic',(req,res)=>res.json({success:true,diagnostic:care.diagnostic()}));
module.exports=router;
