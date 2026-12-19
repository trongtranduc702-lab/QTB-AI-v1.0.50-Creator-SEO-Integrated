'use strict';

const express = require('express');
const background = require('../services/vietsub-background');
const remote = require('../services/remote-media-worker');
const governor = require('../services/job-resource-governor');
const storageProbe = require('../services/shared-storage-probe');

const router = express.Router();
function authorized(req) {
  const supplied = String(req.headers['x-qtb-worker-token'] || '');
  return require('../services/security').tokenMatches(supplied, remote.token(), process.env.QTB_MEDIA_WORKER_TOKEN_PREVIOUS);
}
function workerOnly(req,res,next) {
  if (!authorized(req)) return res.status(401).json({ success:false, error:'Unauthorized worker request.' });
  if (!['worker','all'].includes(remote.role())) return res.status(409).json({ success:false, error:'Node này không ở chế độ media worker.' });
  next();
}
router.use((req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
router.use(workerOnly);
router.get('/health', (req,res) => {
  res.json({ success:true, ok:true, role:remote.role(), pid:process.pid, resource:governor.snapshot(), capacity:governor.capacityPlan(), vietsubQueue:background.queueSummary() });
});
router.post('/storage-probe', (req,res) => {
  try {
    const result = storageProbe.verifyProbe(req.body?.relativePath, req.body?.sha256);
    if (!result.ok) return res.status(result.error === 'probe_not_visible' ? 404 : 409).json({ success:false, ...result });
    res.json({ success:true, ...result, role:remote.role(), pid:process.pid });
  } catch (error) {
    res.status(400).json({ success:false, ok:false, error:String(error?.message || error) });
  }
});
router.post('/vietsub/:jobId/start', (req,res) => {
  const result = background.startJob(req.params.jobId, { force:!!req.body?.force, forceLocal:true });
  if (!result.ok) return res.status(409).json({ success:false, ...result });
  res.status(result.queued ? 202 : 200).json({ success:true, ...result });
});
router.post('/vietsub/:jobId/cancel', (req,res) => {
  const result = background.cancelJob(req.params.jobId, { forceLocal:true });
  if (!result.ok) return res.status(409).json({ success:false, ...result });
  res.json({ success:true, ...result });
});
module.exports=router;
