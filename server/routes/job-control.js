'use strict';

const express = require('express');
const history = require('../services/job-history');

const router = express.Router();
function userId(req) {
  if (req.user?.userId) return String(req.user.userId);
  if (process.env.NODE_ENV !== 'production') return String(req.query.userId || req.body?.userId || 'demo_user');
  return '';
}
router.get('/hidden', (req, res) => {
  const uid = userId(req);
  if (!uid) return res.status(401).json({ success:false, error:'Bạn cần đăng nhập.' });
  res.json({ success:true, hidden:history.list(uid) });
});
router.post('/hide', (req, res) => {
  const uid = userId(req);
  if (!uid) return res.status(401).json({ success:false, error:'Bạn cần đăng nhập.' });
  const keys = Array.isArray(req.body?.keys) ? req.body.keys : [req.body?.key].filter(Boolean);
  res.json({ success:true, hidden:history.hide(uid, keys) });
});
router.post('/restore-all', (req, res) => {
  const uid = userId(req);
  if (!uid) return res.status(401).json({ success:false, error:'Bạn cần đăng nhập.' });
  res.json({ success:true, hidden:history.restoreAll(uid) });
});

module.exports = router;
