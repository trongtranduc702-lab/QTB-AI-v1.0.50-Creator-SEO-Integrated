const express = require("express");
const { readDB, getUser } = require("../data/db");
const coinLedger = require("../services/coin-ledger");
const { normalizeSubscription } = require("../services/subscription");
const planPolicy = require("../services/plan-policy");
const { publicPackages } = require("../services/topup-packages");
const growth = require("../services/growth-lifecycle");
const credits890 = require("../services/credits-insights-v890");

const router = express.Router();
function requireOwnUser(req, res, next) {
  if (process.env.NODE_ENV !== "production") return next();
  if (req.user && req.user.userId === req.params.userId) return next();
  return res.status(403).json({ success: false, error: "Không có quyền xem dữ liệu tài khoản này." });
}
router.use("/:userId", requireOwnUser);

router.post("/:userId/billing-preview", (req,res)=>{
  const db=readDB(); getUser(db,req.params.userId);
  const preview=require("../services/billing-final").estimate(req.body?.feature,req.body||{});
  res.setHeader("Cache-Control","no-store");
  res.json({success:true,...preview,serverAuthoritative:true,note:"Giá hiển thị là ước tính; server xác nhận lại trước khi charge."});
});

// Get user balance
router.get("/:userId/balance", (req, res) => {
  const db = readDB();
  const user = getUser(db, req.params.userId);
  res.json({ balance: user.balance });
});

// Get user profile (balance + info)
router.get("/:userId/profile", (req, res) => {
  const db = readDB();
  const user = getUser(db, req.params.userId);
  res.json({
    balance: user.balance,
    name: user.name || req.params.userId,
    email: user.email || "",
    avatar: user.avatar || "",
    createdAt: user.createdAt || null,
    subscription: normalizeSubscription(user),
    plan: planPolicy.currentPlan(user),
    quota: planPolicy.quotaSnapshot(db, req.params.userId, user)
  });
});



// Get current monthly subscription
router.get("/:userId/subscription", (req, res) => {
  const db = readDB();
  const user = getUser(db, req.params.userId);
  res.json({ success: true, subscription: normalizeSubscription(user) });
});

// Billing center: current plan, quota and payment history.
router.get("/:userId/billing", (req, res) => {
  const db = readDB();
  const user = getUser(db, req.params.userId);
  const payments = (db.requests || []).filter(r => r.userId === req.params.userId).sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,100).map(r=>({id:r.id,kind:r.kind||"coin",packageId:r.packageId,packageLabel:r.packageLabel,amount:Number(r.amount||0),coins:Number(r.coins||0),status:r.status,createdAt:r.createdAt,approvedAt:r.approvedAt||null,transactionRef:r.transactionRef||"",paymentProvider:r.autoApprovedBy||"manual",invoiceNo:r.invoiceNo||null,planId:r.planId||null,planName:r.planName||null,subscriptionEndsAt:r.subscriptionEndsAt||null}));
  const created=growth.expiryNotifications(db); if(created) require("../data/db").writeDB(db);
  res.json({success:true,subscription:normalizeSubscription(user),plan:planPolicy.currentPlan(user),quota:planPolicy.quotaSnapshot(db,req.params.userId,user),plans:planPolicy.publicPolicies(),packages:publicPackages("subscription"),payments,lifecycle:growth.lifecycleSnapshot(db,req.params.userId,user),notifications:(db.notifications||[]).filter(n=>n.userId===req.params.userId).slice().sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,20)});
});

// QTB Credits Center v8.90 — dùng cùng ví legacy Coin (1 Credit = 1 Coin), không tạo ví song song.
router.get("/:userId/credits", (req, res) => {
  const db = readDB();
  getUser(db, req.params.userId);
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, ...credits890.summary(db, req.params.userId, { limit: req.query.limit }) });
});

// Get full Coin ledger for a user
router.get("/:userId/coin-ledger", (req, res) => {
  const db = readDB();
  const limit = Math.min(parseInt(req.query.limit, 10) || 80, 200);
  const user = getUser(db, req.params.userId);
  res.json({
    success: true,
    balance: user.balance,
    ledger: coinLedger.userLedger(db, req.params.userId, limit)
  });
});

// Get user top-up history
router.get("/:userId/history", (req, res) => {
  const db = readDB();
  const history = db.requests
    .filter(r => r.userId === req.params.userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ history });
});

module.exports = router;
