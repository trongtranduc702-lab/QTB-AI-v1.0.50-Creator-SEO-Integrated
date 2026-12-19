'use strict';
const express=require('express');const pub=require('../services/publish-center');const workspace=require('../services/workspace-platform');const {readDB}=require('../data/db');
const router=express.Router();
function user(req,res){const u=workspace.currentUserId(req);if(!u){res.status(401).json({success:false,error:'Bạn cần đăng nhập.'});return null;}return u;}function canJob(u,j){if(process.env.NODE_ENV!=='production')return true;if(j.workspaceId){try{workspace.assertRole(readDB(),j.workspaceId,u,'viewer');return true}catch(_){return false}}return j.projectId?workspace.canAccessProject(u,j.projectId,'viewer'):false;}function assertJob(u,id){const j=pub.listJobs().find(x=>x.id===id);if(!j||!canJob(u,j)){const e=new Error('Không có quyền truy cập render job này.');e.status=403;throw e;}return j;}
function wrap(fn){return (req,res)=>{try{return fn(req,res);}catch(e){return res.status(Number(e.status)||500).json({success:false,error:e.message||'Có lỗi xảy ra.',validation:e.validation||undefined});}};}
router.get('/presets',wrap((req,res)=>res.json({success:true,presets:Object.values(pub.PRESETS)})));
router.get('/jobs',wrap((req,res)=>{const u=user(req,res);if(!u)return;res.json({success:true,jobs:pub.listJobs().filter(j=>canJob(u,j))});}));
router.get('/history',wrap((req,res)=>{const u=user(req,res);if(!u)return;const allowed=new Set(pub.listJobs().filter(j=>canJob(u,j)).map(j=>j.id));res.json({success:true,history:pub.history().filter(x=>allowed.has(x.jobId))});}));
router.get('/validate/:jobId',wrap((req,res)=>{const u=user(req,res);if(!u)return;assertJob(u,req.params.jobId);res.json({success:true,...pub.validate(req.params.jobId,req.query.presetId||'tiktok-vertical')});}));
router.post('/metadata',wrap((req,res)=>{const u=user(req,res);if(!u)return;assertJob(u,req.body?.jobId);res.json({success:true,metadata:pub.metadata({projectId:req.body?.projectId,jobId:req.body?.jobId,presetId:req.body?.presetId})});}));
router.post('/package',wrap((req,res)=>{const u=user(req,res);if(!u)return;assertJob(u,req.body?.jobId);const out=pub.createPackage({jobId:req.body?.jobId,projectId:req.body?.projectId,presetId:req.body?.presetId,force:!!req.body?.force,meta:req.body?.metadata||{}});res.status(201).json({success:true,publish:out});}));
module.exports=router;
