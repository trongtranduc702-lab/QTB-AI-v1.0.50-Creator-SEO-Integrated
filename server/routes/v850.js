'use strict';
const express=require('express');
const workspace=require('../services/workspace-platform');
const svc=require('../services/content-automation-v850');
const router=express.Router();
function uid(req,res){const u=workspace.currentUserId(req);if(!u){res.status(401).json({success:false,error:'Bạn cần đăng nhập.'});return null;}return u;}
function wrap(fn){return async(req,res)=>{try{return await fn(req,res);}catch(e){return res.status(Number(e.status)||500).json({success:false,error:e.message||'Có lỗi xảy ra.',validation:e.validation||undefined});}};}
router.get('/workspaces/:workspaceId/status',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,...svc.status(u,req.params.workspaceId)});}));
router.get('/workspaces/:workspaceId/brand-kit',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,brandKit:svc.brandKit(u,req.params.workspaceId)});}));
router.put('/workspaces/:workspaceId/brand-kit',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,brandKit:svc.saveBrandKit(u,req.params.workspaceId,req.body||{})});}));
router.get('/workspaces/:workspaceId/campaigns',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,campaigns:svc.listCampaigns(u,req.params.workspaceId)});}));
router.post('/workspaces/:workspaceId/campaigns',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,campaign:svc.createCampaign(u,req.params.workspaceId,req.body||{})});}));
router.post('/workspaces/:workspaceId/campaigns/from-projects',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,campaign:svc.createCampaignFromProjects(u,req.params.workspaceId,req.body||{})});}));
router.get('/workspaces/:workspaceId/campaigns/:campaignId',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,campaign:svc.campaign(u,req.params.workspaceId,req.params.campaignId)});}));
router.post('/workspaces/:workspaceId/campaigns/:campaignId/projects',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,campaign:svc.attachProjects(u,req.params.workspaceId,req.params.campaignId,req.body?.projectIds||[])});}));
router.delete('/workspaces/:workspaceId/campaigns/:campaignId/projects/:projectId',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,campaign:svc.detachProject(u,req.params.workspaceId,req.params.campaignId,req.params.projectId)});}));
router.post('/workspaces/:workspaceId/campaigns/:campaignId/generate',wrap(async(req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,variants:await svc.generateVariants(u,req.params.workspaceId,req.params.campaignId,{regenerate:!!req.body?.regenerate})});}));
router.get('/workspaces/:workspaceId/campaigns/:campaignId/variants',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,variants:svc.variants(u,req.params.workspaceId,req.params.campaignId)});}));
router.patch('/workspaces/:workspaceId/variants/:variantId',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,variant:svc.patchVariant(u,req.params.workspaceId,req.params.variantId,req.body||{})});}));
router.get('/workspaces/:workspaceId/calendar',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,calendar:svc.calendar(u,req.params.workspaceId,req.query||{})});}));
router.post('/workspaces/:workspaceId/calendar',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,item:svc.schedule(u,req.params.workspaceId,req.body||{})});}));
router.patch('/workspaces/:workspaceId/calendar/:calendarId',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,item:svc.updateCalendar(u,req.params.workspaceId,req.params.calendarId,req.body||{})});}));
router.post('/workspaces/:workspaceId/calendar/:calendarId/retry',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,...svc.retryCalendar(u,req.params.workspaceId,req.params.calendarId,{force:!!req.body?.force})});}));
router.post('/workspaces/:workspaceId/calendar/:calendarId/published',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,...svc.markPublished(u,req.params.workspaceId,req.params.calendarId,req.body||{})});}));
router.post('/workspaces/:workspaceId/calendar/:calendarId/prepare-publish',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,...svc.preparePublish(u,req.params.workspaceId,req.params.calendarId,{force:!!req.body?.force})});}));
router.post('/workspaces/:workspaceId/autopilot',wrap(async(req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,...await svc.autopilot(u,req.params.workspaceId,req.body||{})});}));
module.exports=router;
