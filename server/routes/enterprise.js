const express=require('express');
const platform=require('../services/workspace-platform');
const ent=require('../services/enterprise-platform');
const router=express.Router();
function uid(req,res){const u=platform.currentUserId(req);if(!u){res.status(401).json({success:false,error:'Bạn cần đăng nhập.'});return null;}return u;}
function wrap(fn){return async(req,res)=>{try{return await fn(req,res);}catch(e){return res.status(Number(e.status)||500).json({success:false,error:e.message||'Có lỗi xảy ra.'});}};}
router.get('/marketplace',wrap((req,res)=>res.json({success:true,templates:ent.marketplaceList(req.query)})));
router.get('/organizations',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,organizations:ent.orgList(u)});}));
router.post('/organizations',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,organization:ent.createOrg(u,req.body?.name,req.body?.workspaceIds||[])});}));
router.post('/organizations/:orgId/workspaces',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,organization:ent.addOrgWorkspace(u,req.params.orgId,req.body?.workspaceId)});}));
router.post('/organizations/:orgId/domains',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,domain:ent.configureDomain(u,req.params.orgId,req.body?.domain)});}));
router.post('/organizations/:orgId/domains/:domainId/verify',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,domain:ent.verifyDomain(u,req.params.orgId,req.params.domainId,req.body?.proof)});}));
router.put('/organizations/:orgId/sso',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,sso:ent.setSso(u,req.params.orgId,req.body||{})});}));
router.get('/:workspaceId/control-center',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,...ent.controlCenter(u,req.params.workspaceId)});}));
router.get('/:workspaceId/analytics',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,...ent.analytics(u,req.params.workspaceId,req.query.days)});}));
router.post('/:workspaceId/analytics/social',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,metric:ent.recordSocialMetric(u,req.params.workspaceId,req.body||{})});}));
router.get('/:workspaceId/notifications',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,prefs:ent.prefs(u,req.params.workspaceId),notifications:ent.inbox(u,req.params.workspaceId,req.query.limit)});}));
router.patch('/:workspaceId/notifications/preferences',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,prefs:ent.updatePrefs(u,req.params.workspaceId,req.body||{})});}));
router.post('/:workspaceId/notifications/:notificationId/read',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,notification:ent.markRead(u,req.params.workspaceId,req.params.notificationId)});}));
router.get('/:workspaceId/billing',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,...ent.billingSummary(u,req.params.workspaceId)});}));
router.post('/:workspaceId/billing/change-plan',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,...ent.changePlan(u,req.params.workspaceId,req.body?.planId)});}));
router.post('/:workspaceId/marketplace/publish/:templateId',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,listing:ent.publishTemplate(u,req.params.workspaceId,req.params.templateId,req.body||{})});}));
router.post('/:workspaceId/marketplace/install/:listingId',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.status(201).json({success:true,template:ent.installMarketplace(u,req.params.workspaceId,req.params.listingId)});}));
router.post('/:workspaceId/marketplace/review/:listingId',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,review:ent.reviewMarketplace(u,req.params.workspaceId,req.params.listingId,req.body?.rating,req.body?.text)});}));
router.delete('/:workspaceId/marketplace/:listingId',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,listing:ent.unpublish(u,req.params.workspaceId,req.params.listingId)});}));
router.get('/:workspaceId/policy',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,policy:ent.policy(u,req.params.workspaceId)});}));
router.patch('/:workspaceId/policy',wrap((req,res)=>{const u=uid(req,res);if(!u)return;res.json({success:true,policy:ent.updatePolicy(u,req.params.workspaceId,req.body||{})});}));
router.get('/:workspaceId/audit-export',wrap((req,res)=>{const u=uid(req,res);if(!u)return;const out=ent.auditExport(u,req.params.workspaceId);res.setHeader('Content-Disposition',`attachment; filename="qtb-audit-${req.params.workspaceId}.json"`);res.json(out);}));
module.exports=router;
