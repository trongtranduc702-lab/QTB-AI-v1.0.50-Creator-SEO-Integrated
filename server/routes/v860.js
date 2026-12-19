'use strict';
const express=require('express');
const {readDB,writeDB,getUser}=require('../data/db');
const routerSvc=require('../services/creator-ai-router-v860');
const byok=require('../services/byok-vault');
const router=express.Router();
function uid(req,res){const id=req.user?.userId||(process.env.NODE_ENV!=='production'?(req.body?.userId||req.query?.userId):null);if(!id){res.status(401).json({success:false,error:'Bạn cần đăng nhập.'});return null;}return String(id);}
function wrap(fn){return async(req,res)=>{try{await fn(req,res);}catch(e){res.status(Number(e.status)||500).json({success:false,error:e.message||'Có lỗi xảy ra.',code:e.code||undefined});}};}
router.get('/status',wrap((req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();res.json({success:true,...routerSvc.status(db,u),wallet:routerSvc.budgetSnapshot(db,u)});}));
router.get('/wallet',wrap((req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();res.json({success:true,...routerSvc.budgetSnapshot(db,u)});}));
router.put('/budget',wrap((req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();const budget=routerSvc.setBudget(db,u,req.body||{});writeDB(db);res.json({success:true,budget,wallet:routerSvc.budgetSnapshot(db,u)});}));
router.post('/estimate',wrap(async(req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();const b=routerSvc.budgetSnapshot(db,u);const funding=req.body?.funding||(b.budget.preferByok?'byok':'qtb');res.json({success:true,estimate:await routerSvc.preview(db,u,{...req.body,funding}),wallet:b});}));
router.post('/plan-scenes',wrap((req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();const b=routerSvc.budgetSnapshot(db,u);res.json({success:true,plan:routerSvc.planScenes(req.body?.scenes||[],{...req.body,funding:req.body?.funding||(b.budget.preferByok?'byok':'qtb')})});}));
router.post('/generate',wrap(async(req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();getUser(db,u);const out=await routerSvc.generate(db,u,req.body||{});res.status(202).json({success:true,...out});}));
router.get('/jobs/:jobId',wrap(async(req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();const job=await routerSvc.refresh(db,u,req.params.jobId);res.json({success:true,job,wallet:routerSvc.budgetSnapshot(db,u)});}));
router.get('/byok',wrap((req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();res.json({success:true,credentials:byok.list(db,u),vault:byok.status()});}));
router.post('/byok/:provider',wrap((req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();const cred=byok.save(db,u,req.params.provider,req.body?.apiKey,{persist:!!req.body?.persist,configId:req.body?.configId,label:req.body?.label});writeDB(db);res.status(201).json({success:true,credential:cred,vault:byok.status()});}));
router.delete('/byok/:provider',wrap((req,res)=>{const u=uid(req,res);if(!u)return;const db=readDB();const out=byok.remove(db,u,req.params.provider);writeDB(db);res.json({success:true,...out});}));
module.exports=router;
