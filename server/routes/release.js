'use strict';
const express=require('express');const release=require('../services/release-manager');const lts=require('../services/lts-platform');const pv=require('../services/production-validation');const distribution=require('../services/distribution-manager');const sessions=require('./admin-sessions');
const router=express.Router();
function isLocal(req){const ip=String(req.ip||req.socket?.remoteAddress||'');return /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ip);}function isAdmin(req){const a=String(req.headers.authorization||'');const t=a.startsWith('Bearer ')?a.slice(7):'';const p=t?sessions.get(t):null;return !!p&&p.role==='admin';}function canControl(req){return (process.env.NODE_ENV!=='production'&&isLocal(req))||isAdmin(req);}function control(req,res){if(canControl(req))return true;res.status(403).json({success:false,error:'Release/LTS control chỉ cho máy local hoặc phiên admin.'});return false;}
function wrap(fn){return async(req,res)=>{try{return await fn(req,res);}catch(e){return res.status(Number(e.status)||500).json({success:false,error:e.message||'Có lỗi xảy ra.'});}};}
router.get('/status',wrap((req,res)=>{const st=release.state();if(!canControl(req))return res.json({success:true,version:st.version,channel:st.channel,updateAvailable:st.updateAvailable,manifestUrlConfigured:st.manifestUrlConfigured});res.json({success:true,...st});}));
router.patch('/config',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,config:release.setConfig(req.body||{})});}));
router.post('/check',wrap(async(req,res)=>{if(!control(req,res))return;res.json({success:true,...await release.check({url:req.body?.url||null})});}));
router.post('/download',wrap(async(req,res)=>{if(!control(req,res))return;res.status(201).json({success:true,pending:await release.download(),plan:release.applyPlan()});}));
router.delete('/pending',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,cleared:release.clearPending()});}));
router.get('/apply-plan',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,...release.applyPlan()});}));
router.get('/lts-status',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,...lts.status()});}));
router.get('/security-audit',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,...lts.securityAudit()});}));
router.get('/benchmark',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,...lts.benchmark()});}));
router.get('/migration-dry-run',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,...lts.migrationDryRun()});}));
router.post('/disaster-bundle',wrap((req,res)=>{if(!control(req,res))return;res.status(201).json({success:true,...lts.disasterBundle()});}));
router.get('/production-validation',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,last:pv.last(),quick:pv.quick()});}));
router.post('/production-validation/run',wrap((req,res)=>{if(!control(req,res))return;const mode=String(req.body?.mode||'quick');const report=mode==='suite'?pv.suite():pv.quick();res.status(201).json({success:true,report});}));
router.get('/distribution',wrap((req,res)=>{if(!control(req,res))return;res.json({success:true,...distribution.preview()});}));
module.exports=router;
