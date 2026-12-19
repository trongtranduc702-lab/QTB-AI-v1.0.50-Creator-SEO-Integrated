/**
 * Webhook SePay — TỰ ĐỘNG DUYỆT nạp coin AN TOÀN.
 *
 * SePay (sepay.vn) đọc biến động số dư tài khoản ngân hàng của bạn và gọi URL này
 * mỗi khi có TIỀN VÀO, kèm: số tiền + nội dung CK. Server đối chiếu với yêu cầu nạp
 * đang chờ (theo "NAPCOIN<coins>" + đúng số tiền) → cộng coin. Vì SePay chỉ báo khi
 * tiền THẬT đã vào, nên không ai gian lận bằng cách gõ nội dung được.
 *
 * Cấu hình:
 *   .env  →  SEPAY_API_KEY=khoá_bạn_đặt_trong_SePay
 *   SePay dashboard → Webhook URL: https://TÊN-MIỀN-CỦA-BẠN/api/sepay/webhook
 *                     Kiểu xác thực: API Key (Authorization: Apikey <khoá>)
 */
const express = require("express");
const crypto = require("crypto");
const { readDB, writeDB } = require("../data/db");
const { grantTopup } = require("../services/topup-grant");

const router = express.Router();

router.post("/webhook", (req, res) => {
  // 1) Xác thực: SePay gửi header  Authorization: Apikey <SEPAY_API_KEY>
  const expected = (process.env.SEPAY_API_KEY || "").trim();
  if (!expected) {
    return res.status(503).json({ success: false, error: "SePay webhook chưa được bật. Hãy cấu hình SEPAY_API_KEY." });
  }
  const auth = (req.headers.authorization || "").trim();
  const token = auth.replace(/^Apikey\s+/i, "").replace(/^Bearer\s+/i, "").trim();
  const left = Buffer.from(token);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
    return res.status(401).json({ success: false, error: "Unauthorized" });
  }

  const b = req.body || {};
  // SePay: transferType "in"=tiền vào; transferAmount=số tiền; content=nội dung CK; id=mã giao dịch SePay
  const transferType = (b.transferType || b.transfer_type || "").toLowerCase();
  const amount  = Number(b.transferAmount || b.amount || 0);
  const content = String(b.content || b.description || b.transferContent || "");
  const sepayId = String(b.id || b.referenceCode || b.transactionId || "");

  if (transferType && transferType !== "in")
    return res.json({ success: true, skipped: "không phải tiền vào" });
  if (!sepayId) return res.status(400).json({ success: false, error: "Webhook thiếu mã giao dịch SePay." });
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ success: false, error: "Số tiền giao dịch không hợp lệ." });

  const db = readDB();

  // 2) Chống xử lý trùng 1 giao dịch
  db.sepayTxns = db.sepayTxns || [];
  if (sepayId && db.sepayTxns.includes(sepayId))
    return res.json({ success: true, skipped: "đã xử lý" });

  // 3) Đối chiếu mọi loại gói theo nội dung chuyển khoản server đã cấp.
  // Hỗ trợ cả NAPCOIN... và GOITHANG... mà không cần hard-code từng loại.
  const compactContent = content.toUpperCase().replace(/\s+/g, "");

  // 4) Tìm yêu cầu đang chờ KHỚP: đúng nội dung server đã tạo + đúng số tiền.
  const candidates = db.requests
    .filter(r => {
      if (r.status !== "pending" || Number(r.amount) !== amount) return false;
      const expected = String(r.expectedNote || r.note || "").toUpperCase().replace(/\s+/g, "");
      return !!expected && compactContent.includes(expected);
    })
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

  if (!candidates.length) {
    // Không khớp yêu cầu nào → ghi nhận để admin xem, KHÔNG cộng coin
    db.sepayTxns.push(sepayId);
    db.sepayUnmatched = db.sepayUnmatched || [];
    db.sepayUnmatched.push({ sepayId, amount, content, at: new Date().toISOString() });
    writeDB(db);
    return res.json({ success: true, matched: false, reason: "Không tìm thấy yêu cầu chờ khớp" });
  }

  // 5) Duyệt yêu cầu cũ nhất khớp
  const request = candidates[0];
  const result = grantTopup(db, request);
  request.autoApprovedBy = "sepay";
  request.sepayId = sepayId;
  db.billingEvents = db.billingEvents || [];
  db.billingEvents.push({id:"bill_"+Date.now()+"_"+crypto.randomBytes(3).toString("hex"),provider:"sepay",providerEventId:sepayId,userId:request.userId,requestId:request.id,kind:request.kind||"coin",packageId:request.packageId,planId:request.planId||null,amount:Number(amount||0),status:result&&result.ok?"paid":"failed",createdAt:new Date().toISOString()});
  if (db.billingEvents.length > 5000) db.billingEvents = db.billingEvents.slice(-5000);
  if (sepayId) db.sepayTxns.push(sepayId);
  writeDB(db);

  return res.json({ success: true, matched: true, requestId: request.id, kind: request.kind || 'coin', coins: Number(request.coins || 0), subscription: result.subscription || null, newBalance: result.newBalance });
});

// Xem các giao dịch SePay chưa khớp (cho admin tham khảo) — cần Bearer admin
router.get("/unmatched", (req, res) => {
  const adminSessions = require("./admin-sessions");
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token || !adminSessions.has(token)) return res.status(401).json({ success: false });
  const db = readDB();
  res.json({ success: true, unmatched: (db.sepayUnmatched || []).slice().reverse() });
});

module.exports = router;
