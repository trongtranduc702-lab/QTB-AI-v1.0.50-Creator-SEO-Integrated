const express = require('express');
const mediaJobs = require('../services/media-jobs');
const mediaQueue = require('../services/media-task-queue');

const router = express.Router();
function canAccess(req, userId) {
  if (req.user && req.user.userId) return String(req.user.userId) === String(userId);
  return process.env.NODE_ENV !== 'production';
}

router.get('/user/:userId', (req, res) => {
  const userId = String(req.params.userId || '').trim();
  if (!userId || !canAccess(req, userId)) return res.status(403).json({ success: false, error: 'Không có quyền xem tác vụ.' });
  res.json({ success: true, mediaJobs: mediaJobs.list(userId) });
});

router.get('/queue/summary', (req, res) => {
  const userId = req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.query.userId || 'demo_user') : '');
  if (!userId) return res.status(401).json({ success:false, error:'Bạn cần đăng nhập.' });
  res.json({ success:true, queue:mediaQueue.summary() });
});

router.get('/:jobId', (req, res) => {
  const userId = req.user?.userId || (process.env.NODE_ENV !== 'production' ? String(req.query.userId || 'demo_user') : '');
  if (!userId) return res.status(401).json({ success: false, error: 'Bạn cần đăng nhập.' });
  const job = mediaJobs.getForOwner(req.params.jobId, userId);
  if (!job) return res.status(404).json({ success: false, error: 'Không tìm thấy tác vụ.' });
  res.json({ success: true, job });
});

module.exports = router;
