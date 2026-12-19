/**
 * Affiliate / Referral routes
 * GET  /api/referral/:userId        → full affiliate dashboard data
 * POST /api/referral/:userId/link   → link a referrer's code (one-time, irreversible)
 *
 * Commission is credited in routes/admin.js when a top-up request is approved.
 */
const express = require("express");
const { readDB, writeDB, getUser, findUserIdByReferralCode } = require("../data/db");

const router = express.Router();

// ── Config (matches the affiliate screenshot) ──────────────────────────────────
const GOLD_THRESHOLD = 1000;          // coins of total affiliate earnings to reach Vàng
const SITE_BASE      = process.env.SITE_BASE || ""; // e.g. "https://qtb.ai"; falls back to request origin
const RATE_VND       = "10 XU = 25,000 VND";
const MIN_WITHDRAW   = 80; // XU
const MAX_BANKS      = 3;  // mỗi user tối đa 3 tài khoản ngân hàng

// Cấu hình do admin chỉnh (lưu trong db.settings)
function getSettings(db) {
  if (!db.settings) db.settings = {};
  if (typeof db.settings.referralSignupBonus !== "number") db.settings.referralSignupBonus = 1.5; // xu thưởng / 1 người giới thiệu nạp lần đầu
  if (typeof db.settings.minWithdraw !== "number") db.settings.minWithdraw = MIN_WITHDRAW;
  return db.settings;
}

function rankOf(earnings) {
  return (earnings || 0) >= GOLD_THRESHOLD ? "gold" : "silver";
}

function rankInfo(earnings) {
  const rank = rankOf(earnings);
  if (rank === "gold") {
    return { rank, label: "Vàng", percent: 15, next: null, progress: 1, progressLabel: "Hạng cao nhất" };
  }
  return {
    rank, label: "Bạc", percent: 10,
    next: { label: "Vàng", threshold: GOLD_THRESHOLD },
    progress: Math.min(1, (earnings || 0) / GOLD_THRESHOLD),
    progressLabel: `${Math.min(earnings || 0, GOLD_THRESHOLD)} / ${GOLD_THRESHOLD.toLocaleString()} coins`
  };
}

// ── GET dashboard data ─────────────────────────────────────────────────────────
router.get("/:userId", (req, res) => {
  const userId = req.params.userId;
  if (!userId || userId === "guest") {
    return res.json({ loggedIn: false });
  }

  const db = readDB();
  const user = getUser(db, userId);
  writeDB(db); // persist any lazily-generated referral code

  const aff = user.affiliate || { earnings: 0, withdrawable: 0, referredCount: 0 };
  const ri = rankInfo(aff.earnings);

  // People who joined under this user's code
  const referred = [];
  for (const uid in db.users) {
    if (uid === userId) continue;
    const u = db.users[uid];
    if ((u.referredBy || "").toLowerCase() === (user.referralCode || "").toLowerCase()) {
      referred.push({
        name: u.name || uid,
        avatar: u.avatar || "",
        joinedAt: u.createdAt || null
      });
    }
  }
  referred.sort((a, b) => new Date(b.joinedAt || 0) - new Date(a.joinedAt || 0));

  // Reward history for this user
  const log = (db.affiliateLog || [])
    .filter(e => e.referrerId === userId)
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .map(e => ({ fromName: e.fromName, coins: e.coins, baseCoins: e.baseCoins, rate: e.rate, at: e.at }));

  const origin = SITE_BASE || `${req.protocol}://${req.get("host")}`;
  const settings = getSettings(db);

  // Lịch sử rút tiền của user
  const withdrawals = (db.withdrawals || [])
    .filter(w => w.userId === userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  res.json({
    loggedIn: true,
    code: user.referralCode,
    link: `${origin}/?ref=${user.referralCode}`,
    referredBy: user.referredBy || null,
    rank: ri.rank,
    rankLabel: ri.label,
    percent: ri.percent,
    nextRank: ri.next,
    progress: ri.progress,
    progressLabel: ri.progressLabel,
    goldThreshold: GOLD_THRESHOLD,
    withdrawable: aff.withdrawable || 0,
    totalEarnings: aff.earnings || 0,
    referredCount: referred.length,
    referredUsers: referred,
    rewardHistory: log,
    bankAccounts: user.bankAccounts || [],
    withdrawals,
    config: { rateVnd: RATE_VND, minWithdraw: settings.minWithdraw, maxBanks: MAX_BANKS, referralBonus: settings.referralSignupBonus }
  });
});

// ── POST link a referrer code (one-time) ────────────────────────────────────────
router.post("/:userId/link", (req, res) => {
  const userId = req.params.userId;
  const code = (req.body && req.body.code ? String(req.body.code) : "").trim();

  if (!userId || userId === "guest") {
    return res.status(401).json({ success: false, error: "Bạn cần đăng nhập trước." });
  }
  if (!code) {
    return res.status(400).json({ success: false, error: "Vui lòng nhập mã giới thiệu." });
  }

  const db = readDB();
  const user = getUser(db, userId);

  if (user.referredBy) {
    return res.status(400).json({ success: false, error: "Bạn đã liên kết mã giới thiệu rồi, không thể thay đổi." });
  }
  if (code.toLowerCase() === (user.referralCode || "").toLowerCase()) {
    return res.status(400).json({ success: false, error: "Không thể dùng mã giới thiệu của chính bạn." });
  }
  const referrerId = findUserIdByReferralCode(db, code);
  if (!referrerId) {
    return res.status(404).json({ success: false, error: "Mã giới thiệu không tồn tại." });
  }

  user.referredBy = db.users[referrerId].referralCode; // store canonical code
  // bump referrer's referredCount
  const ref = db.users[referrerId];
  ref.affiliate = ref.affiliate || { earnings: 0, withdrawable: 0, referredCount: 0 };
  ref.affiliate.referredCount = (ref.affiliate.referredCount || 0) + 1;
  // 🎁 Thưởng xu được trao khi người này NẠP COIN LẦN ĐẦU (xử lý trong routes/admin.js),
  //    không trao ngay lúc nhập mã (tránh lạm dụng tài khoản ảo).
  writeDB(db);

  res.json({ success: true, referredBy: user.referredBy });
});

// ── Tài khoản ngân hàng (tối đa 3) ──────────────────────────────────────────────
router.post("/:userId/banks", (req, res) => {
  const userId = req.params.userId;
  if (!userId || userId === "guest") return res.status(401).json({ success: false, error: "Cần đăng nhập." });
  const bankName    = (req.body.bankName || "").trim();
  const accountNumber = (req.body.accountNumber || "").trim();
  const accountHolder = (req.body.accountHolder || "").trim();
  if (!bankName || !accountNumber || !accountHolder)
    return res.status(400).json({ success: false, error: "Vui lòng nhập đủ: ngân hàng, số tài khoản, chủ tài khoản." });

  const db = readDB();
  const user = getUser(db, userId);
  if (!Array.isArray(user.bankAccounts)) user.bankAccounts = [];
  if (user.bankAccounts.length >= MAX_BANKS)
    return res.status(400).json({ success: false, error: `Chỉ được lưu tối đa ${MAX_BANKS} tài khoản ngân hàng.` });

  user.bankAccounts.push({ bankName, accountNumber, accountHolder, addedAt: new Date().toISOString() });
  writeDB(db);
  res.json({ success: true, bankAccounts: user.bankAccounts });
});

router.delete("/:userId/banks/:index", (req, res) => {
  const userId = req.params.userId;
  const idx = parseInt(req.params.index, 10);
  const db = readDB();
  const user = getUser(db, userId);
  if (!Array.isArray(user.bankAccounts) || idx < 0 || idx >= user.bankAccounts.length)
    return res.status(404).json({ success: false, error: "Không tìm thấy tài khoản." });
  user.bankAccounts.splice(idx, 1);
  writeDB(db);
  res.json({ success: true, bankAccounts: user.bankAccounts });
});

// ── Yêu cầu rút tiền về ngân hàng ───────────────────────────────────────────────
router.post("/:userId/withdraw", (req, res) => {
  const userId = req.params.userId;
  if (!userId || userId === "guest") return res.status(401).json({ success: false, error: "Cần đăng nhập." });
  const amount = parseInt(req.body.amount, 10);
  const bankIndex = parseInt(req.body.bankIndex, 10);

  const db = readDB();
  const user = getUser(db, userId);
  const settings = getSettings(db);
  const aff = user.affiliate || { earnings: 0, withdrawable: 0, referredCount: 0 };

  if (!Number.isFinite(amount) || amount <= 0)
    return res.status(400).json({ success: false, error: "Số xu rút không hợp lệ." });
  if (amount < settings.minWithdraw)
    return res.status(400).json({ success: false, error: `Rút tối thiểu ${settings.minWithdraw} xu.` });
  if (amount > (aff.withdrawable || 0))
    return res.status(400).json({ success: false, error: "Số xu khả dụng không đủ." });
  if (!Array.isArray(user.bankAccounts) || !user.bankAccounts[bankIndex])
    return res.status(400).json({ success: false, error: "Vui lòng chọn tài khoản ngân hàng." });

  // Giữ tiền: trừ khỏi withdrawable ngay, hoàn lại nếu admin từ chối
  aff.withdrawable -= amount;
  user.affiliate = aff;

  const bank = user.bankAccounts[bankIndex];
  db.withdrawals = db.withdrawals || [];
  const wd = {
    id: "wd_" + require("crypto").randomBytes(5).toString("hex"),
    userId, userName: user.name, userEmail: user.email,
    amount, bank: { ...bank },
    status: "pending", createdAt: new Date().toISOString(), processedAt: null,
  };
  db.withdrawals.push(wd);
  writeDB(db);
  res.json({ success: true, withdrawal: wd, withdrawable: aff.withdrawable });
});

module.exports = router;
