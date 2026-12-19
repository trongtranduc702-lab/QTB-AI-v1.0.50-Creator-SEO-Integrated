/**
 * Route liệt kê các API AI khả dụng — phục vụ dropdown "Chọn API" ở frontend.
 *
 * GET /api/ai/providers                 — tất cả provider đã cấu hình (có API key)
 * GET /api/ai/providers?capability=video — lọc theo loại job (video|image|audio|text)
 * GET /api/ai/providers/all             — admin: cả provider CHƯA cấu hình (để biết còn gì để bật)
 */
const express = require("express");
const ai = require("../services/ai-providers");
const servicePricing = require("../services/service-pricing");

const router = express.Router();


router.get('/pricing', (req, res) => {
  res.json({ success: true, ...servicePricing.publicCatalog() });
});

router.get('/status', (req, res) => {
  const has = (k) => !!String(process.env[k] || '').trim();
  res.json({
    success: true,
    aiReady: ai.listProviders(false).length > 0,
    videoReady: ai.hasRealProvider('video'),
    imageReady: ai.hasRealProvider('image'),
    audioReady: ai.hasRealProvider('audio'),
    vietsubReady: has('OPENAI_API_KEY'),
    ttsReady: has('OPENAI_API_KEY'),
  });
});

router.get("/providers", (req, res) => {
  const cap = req.query.capability;
  if (cap) {
    return res.json({
      capability: cap,
      hasReal: ai.hasRealProvider(cap),     // false → frontend hiểu là sẽ chạy chế độ Demo
      providers: ai.listForCapability(cap, false),
    });
  }
  res.json({ providers: ai.listProviders(false) });
});

// Admin: xem toàn bộ provider (kể cả chưa cấu hình key) để biết cần bật cái nào
router.get("/providers/all", (req, res) => {
  res.json({ providers: ai.listProviders(true) });
});

module.exports = router;
