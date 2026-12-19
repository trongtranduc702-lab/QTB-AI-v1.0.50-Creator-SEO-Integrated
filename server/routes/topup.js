const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");
const { readDB, writeDB, getUser } = require("../data/db");
const storageCfg = require("../storage");
const { getPackage, publicPackages } = require("../services/topup-packages");
const planPolicy = require("../services/plan-policy");
const growth = require("../services/growth-lifecycle");

const router = express.Router();

function resolveUserId(req, requested) {
  if (req.user && req.user.userId) return req.user.userId;
  return process.env.NODE_ENV === "production" ? null : String(requested || "").trim();
}

function cleanText(v, max = 500) {
  return String(v || "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, max);
}

function normalize(v) {
  return String(v || "").replace(/\s+/g, "").toUpperCase();
}

function cleanupUploadedProof(file) {
  if (!file || !file.path) return;
  try { fs.unlinkSync(file.path); } catch (_) { /* ignore */ }
}

function validProofMagic(file) {
  if (!file || !file.path) return true;
  try {
    const fd = fs.openSync(file.path, "r");
    const buf = Buffer.alloc(16);
    const read = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    if (read < 4) return false;
    const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const png = buf.slice(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    const webp = buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP";
    return jpg || png || webp;
  } catch (_) { return false; }
}

const proofUpload = multer({
  storage: multer.diskStorage({
    destination(req, file, cb) {
      try { storageCfg.ensureWritableDirs(); } catch (_) { /* handled by multer */ }
      cb(null, storageCfg.PROOFS_DIR);
    },
    filename(req, file, cb) {
      const ext = path.extname(file.originalname || "").toLowerCase();
      const safeExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext) ? ext : ".jpg";
      cb(null, "proof_" + Date.now() + "_" + crypto.randomBytes(8).toString("hex") + safeExt);
    }
  }),
  limits: { fileSize: 6 * 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    if (/^image\/(jpeg|png|webp)$/i.test(file.mimetype || "")) return cb(null, true);
    cb(new Error("Chỉ nhận ảnh JPG, PNG hoặc WEBP."));
  }
});

function createTopupRequest(req, res) {
  if (req.file && !validProofMagic(req.file)) {
    cleanupUploadedProof(req.file);
    return res.status(400).json({ success: false, error: "File biên lai không phải ảnh JPG, PNG hoặc WEBP hợp lệ." });
  }
  const userId = resolveUserId(req, req.body && req.body.userId);
  const pkg = getPackage(req.body && req.body.packageId);
  const transactionRef = cleanText(req.body && req.body.transactionRef, 220);
  const note = cleanText(req.body && req.body.note, 220);
  const qrMethod = cleanText((req.body && req.body.qrMethod) || "Techcombank", 80);
  const couponCode = growth.cleanCode(req.body && req.body.couponCode);

  if (!userId) {
    cleanupUploadedProof(req.file);
    return res.status(401).json({ success: false, error: "Vui lòng đăng nhập." });
  }
  if (!pkg) {
    cleanupUploadedProof(req.file);
    return res.status(400).json({ success: false, error: "Gói nạp Coin không hợp lệ. Hãy tải lại trang và chọn lại gói." });
  }
  if (!transactionRef) {
    cleanupUploadedProof(req.file);
    return res.status(400).json({ success: false, error: "Thiếu mã giao dịch hoặc nội dung chuyển khoản." });
  }

  const proof = req.file ? {
    filename: req.file.filename,
    originalName: cleanText(req.file.originalname || "proof", 180),
    mimeType: req.file.mimetype || "image/jpeg",
    size: req.file.size || 0,
    url: "/proofs/" + req.file.filename,
    uploadedAt: new Date().toISOString()
  } : null;

  const db = readDB();
  const profile = req.user ? { name: req.user.name, email: req.user.email, avatar: req.user.avatar } : undefined;
  const user = getUser(db, userId, profile);
  const expectedNote = pkg.transferNote;
  const contentMatched = normalize(transactionRef) === normalize(expectedNote) || normalize(note) === normalize(expectedNote);
  const proration = growth.subscriptionProration(user, pkg);
  if (!proration.ok) { cleanupUploadedProof(req.file); return res.status(400).json({ success:false, error:proration.error }); }
  let couponQuote = null;
  if (couponCode) {
    couponQuote = growth.quoteCoupon(db, userId, couponCode, { ...pkg, amount: proration.finalAmount });
    if (!couponQuote.ok) { cleanupUploadedProof(req.file); return res.status(400).json({ success:false, error:couponQuote.error || "Mã ưu đãi không hợp lệ." }); }
  }

  // Chặn double-click/retry tạo nhiều yêu cầu giống nhau trong vài giây.
  const duplicate = (db.requests || []).find(r =>
    r.userId === userId &&
    r.packageId === pkg.id &&
    r.status === "pending" &&
    Date.now() - new Date(r.createdAt || 0).getTime() < 15_000
  );
  if (duplicate) {
    cleanupUploadedProof(req.file);
    return res.status(409).json({ success: false, error: "Yêu cầu này vừa được gửi. Không cần bấm thêm lần nữa.", request: duplicate });
  }

  const request = {
    id: "req_" + Date.now() + "_" + crypto.randomBytes(4).toString("hex"),
    userId,
    packageId: pkg.id,
    kind: pkg.kind || 'coin',
    packageLabel: (pkg.kind === 'subscription') ? `${pkg.planName || 'Gói tháng'} · ${pkg.durationDays || 30} ngày` : `${pkg.coins.toLocaleString("vi-VN")} Coin`,
    planId: pkg.planId || null,
    planName: pkg.planName || null,
    durationDays: pkg.durationDays || null,
    coins: Number(pkg.coins || 0),
    amount: couponQuote ? couponQuote.finalAmount : proration.finalAmount,
    baseAmount: pkg.amount,
    prorationCredit: proration.credit || 0,
    prorationFromPlanId: proration.fromPlanId || null,
    prorationReplaceCurrentPeriod: !!proration.replaceCurrentPeriod,
    couponCode: couponQuote ? couponQuote.coupon.code : null,
    couponId: couponQuote ? couponQuote.coupon.id : null,
    couponDiscount: couponQuote ? couponQuote.discount : 0,
    couponBonusCoins: couponQuote ? couponQuote.bonusCoins : 0,
    couponBonusDays: couponQuote ? couponQuote.bonusDays : 0,
    transactionRef,
    note: note || expectedNote,
    qrMethod,
    proof,
    proofUrl: proof ? proof.url : "",
    hasProof: !!proof,
    userName: user.name || userId,
    userEmail: user.email || "",
    userAvatar: user.avatar || "",
    expectedNote,
    contentMatched,
    pricingSource: "server-authoritative",
    status: "pending",
    createdAt: new Date().toISOString()
  };

  db.requests = db.requests || [];
  db.requests.push(request);
  writeDB(db);

  res.status(201).json({ success: true, request });
}

// Public catalog so every UI uses the same server-approved price list.
router.get("/packages", (req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json({ success: true, packages: publicPackages(req.query.kind) });
});

router.get("/plans", (req,res)=>{
  res.set("Cache-Control","public, max-age=300");
  res.json({success:true,plans:planPolicy.publicPolicies(),packages:publicPackages("subscription"),quotaEnforced:/^(1|true|yes|on)$/i.test(String(process.env.PLAN_QUOTAS_ENFORCED||""))});
});

// Create a new top-up request (pending admin approval).
// Supports JSON and multipart/form-data with one proof image.
router.post("/", (req, res) => {
  if (process.env.NODE_ENV === "production" && !(req.user && req.user.userId)) {
    return res.status(401).json({ success: false, error: "Vui lòng đăng nhập." });
  }
  const contentType = String(req.headers["content-type"] || "");
  if (!contentType.includes("multipart/form-data")) return createTopupRequest(req, res);
  proofUpload.single("proof")(req, res, err => {
    if (err) return res.status(400).json({ success: false, error: err.message || "Không upload được ảnh biên lai." });
    createTopupRequest(req, res);
  });
});

module.exports = router;
