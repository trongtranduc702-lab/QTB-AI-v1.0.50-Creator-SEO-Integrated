/**
 * tts.js (route) — API cho trang công cụ Text-to-Speech độc lập (tts.html)
 *   POST /api/tts/preview   → thử giọng (đoạn ngắn, KHÔNG trừ xu)
 *   POST /api/tts/generate  → tạo file thật, có trừ xu theo độ dài văn bản
 */
const express = require("express");
const { readDB, writeDB, getUser } = require("../data/db");
const ttsService = require("../services/tts");
const usageLimits = require("../services/usage-limits");
const planPolicy = require("../services/plan-policy");
const coinLedger = require("../services/coin-ledger");
const requestBilling=require('../services/request-billing');

const router = express.Router();
function resolveUserId(req, requested) {
  if (req.user && req.user.userId) return req.user.userId;
  return process.env.NODE_ENV === "production" ? null : requested;
}
const previewBuckets = new Map();
function allowPreview(req) {
  const key = (req.user && req.user.userId) || req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const previous = previewBuckets.get(key) || [];
  const recent = previous.filter(ts => now - ts < windowMs);
  if (recent.length >= 8) return false;
  recent.push(now);
  previewBuckets.set(key, recent);
  if (previewBuckets.size > 5000) {
    for (const [bucketKey, timestamps] of previewBuckets) {
      if (!timestamps.some(ts => now - ts < windowMs)) previewBuckets.delete(bucketKey);
    }
  }
  return true;
}

router.get("/status", (req, res) => {
  const configured = ttsService.isOpenAIConfigured() || !!String(process.env.ELEVENLABS_API_KEY||'').trim();
  res.json({ success: true, configured, provider: configured ? "AI" : null, maxChars: 5000 });
});

// ── Nghe thử giọng — tính Coin theo số ký tự thực gửi tới nhà cung cấp ──
router.post("/preview", async (req, res) => {
  if (process.env.NODE_ENV === "production" && !(req.user && req.user.userId)) {
    return res.status(401).json({ success: false, error: "Vui lòng đăng nhập để nghe thử giọng." });
  }
  if (!allowPreview(req)) return res.status(429).json({ success: false, error: "Bạn đã nghe thử quá nhiều lần. Vui lòng chờ khoảng 10 phút." });
  const {text:script,voice="vi-female-north"} = req.body || {};
  if(typeof script!=='string'||!script.trim()||typeof voice!=='string'||voice.length>100){
    return res.status(400).json({success:false,error:'Văn bản hoặc giọng đọc không hợp lệ.'});
  }
  const text=script.slice(0,160);

  if(!ttsService.isVoiceConfigured(voice))return res.status(503).json({success:false,error:'Chưa cấu hình API key cho giọng đã chọn.'});
  const reservation=requestBilling.reserve(req,{amount:ttsService.calcCost(text.length,voice),feature:'tts_preview',title:'Nghe thử giọng AI',note:`${text.length} ký tự · ${String(voice).startsWith('eleven:')?'ElevenLabs':'OpenAI'}`});
  if(!reservation.ok)return res.status(reservation.status||402).json({success:false,error:reservation.error,code:reservation.code});
  const result = await ttsService.synthesizeSpeech({ text, voice, speed: 1, format: "mp3" });
  if (!result.ok) {
    requestBilling.refund(reservation,result.error);
    return res.status(503).json({ success: false, error: result.error });
  }

  // Trả thẳng file audio cho client phát ngay (không cần lưu trữ lâu dài)
  res.setHeader('X-QTB-Coin-Cost',String(reservation.coins));
  if(reservation.newBalance!==undefined)res.setHeader('X-QTB-Coin-Balance',String(reservation.newBalance));
  res.sendFile(result.filePath);
});

// ── Tạo file TTS thật, có trừ xu ──
router.post("/generate", async (req, res) => {
  const { text, voice="vi-female-north", speed, volume, format } = req.body || {};
  if(typeof text!=='string'||!text.trim()||text.length>5000||typeof voice!=='string'||voice.length>100){
    return res.status(400).json({ok:false,error:'Nhập văn bản từ 1 đến 5.000 ký tự và chọn giọng đọc.'});
  }
  const userId = resolveUserId(req, req.body.userId);

  if (!userId) return res.status(401).json({ ok: false, error: "Vui lòng đăng nhập." });

  let db = readDB();
  const profile = req.user ? { name: req.user.name, email: req.user.email, avatar: req.user.avatar } : undefined;
  const user = getUser(db, userId, profile);
  if (!user) return res.status(401).json({ ok: false, error: "Tài khoản không hợp lệ." });

  const cost = ttsService.calcCost(text.length,voice);if(req.body.acceptedCoins!==undefined&&Number(req.body.acceptedCoins)!==cost)return res.status(409).json({ok:false,error:'Giá đã thay đổi. Lấy báo giá lại trước khi tạo giọng.'});
  const planGate = planPolicy.checkTtsQuota(db, userId, user, text.length);
  if (!planGate.ok) {
    return res.status(429).json({ ok:false, error:planGate.error, code:"PLAN_QUOTA_EXCEEDED", quota:planGate.snapshot });
  }
  const gate = usageLimits.checkTts(db, text.length);
  if (!gate.ok) {
    return res.status(429).json({ ok: false, error: gate.error, quota: gate.summary });
  }
  if (user.balance < cost) {
    return res.status(402).json({ ok: false, error: `Không đủ xu (cần ${cost} xu, bạn có ${user.balance} xu).` });
  }

  const budget=require('../services/coin-spend-control').canCharge(db,userId,cost);if(!budget.ok)return res.status(429).json({ok:false,error:budget.error,code:budget.code});
  if(!ttsService.isVoiceConfigured(voice))return res.status(503).json({ok:false,error:'Chưa cấu hình API key cho giọng đã chọn.'});
  const result = await ttsService.synthesizeSpeech({
    text,
    voice: voice || "vi-female-north",
    speed: parseFloat(speed) || 1,
    volume: Math.max(0, Math.min(200, Number.isFinite(Number(volume)) ? Number(volume) : 100)),
    format: format === "wav" ? "wav" : "mp3"
  });

  if (!result.ok) {
    // Không tạo được file → KHÔNG trừ xu
    return res.status(503).json({ ok: false, error: result.error, demo: !!result.demo });
  }

  // Trừ xu sau khi tạo file thành công.
  const usageId = 'tts_' + Date.now() + '_' + Math.random().toString(16).slice(2, 8);
  db=readDB();getUser(db,userId,profile);
  const charge = coinLedger.chargeCoin(db, {
    userId, amount: cost, feature: "tts", type: "charge", sourceId: usageId,
    title: "Text to Speech", note: `${text.length} ký tự`, meta: { voice: voice || "vi-female-north" }
  });
  if (!charge.ok) {
    try { require("fs").unlinkSync(result.filePath); } catch (_) {}
    return res.status(402).json({ ok: false, error: charge.error || "Không thể trừ Coin." });
  }
  usageLimits.recordUsage(db, {
    id: usageId, type: "tts", userId, chars: text.length,
    apiCostUsdEstimate: usageLimits.estimateTtsUsd(text.length), coinCost: cost,
    status: "done", createdAt: new Date().toISOString()
  });
  writeDB(db);

  res.json({
    ok: true,
    url: result.publicUrl,
    filename: "qtb-tts-" + Date.now() + "." + (format === "wav" ? "wav" : "mp3"),
    cost,
    newBalance: charge.newBalance
  });
});

module.exports = router;
