const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const storageCfg = require("../storage");
const { readDB, writeDB, getUser, envAdminCredentials, adminFromEnv } = require("../data/db");
const ledger = require("../services/coin-ledger");
const { normalizeSubscription } = require("../services/subscription");
const adminGoogle = require("../services/admin-google-access");

const router = express.Router();
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// Shared in-memory session token store (also used by jobs.js)
const sessions = require("./admin-sessions");
const staffAccess = require("../services/staff-access");

const ROLE_PERMISSIONS = {
  admin: ["*"],
  support: ["users.read","jobs.read","errors.read","support.notes"]
};
function supportCredentials(){
  const username=String(process.env.SUPPORT_USERNAME||"").trim();
  const password=String(process.env.SUPPORT_PASSWORD||"").trim();
  return username&&password?{username,password}:null;
}
function staffPrincipal(req){ return staffAccess.principal(req); }
function can(principal, permission){ return !!principal && (principal.role==="admin" || (principal.permissions||[]).includes("*") || (principal.permissions||[]).includes(permission)); }

function makeToken() {
  return crypto.randomBytes(24).toString("hex");
}

const loginAttempts = new Map();
function loginWindowMs() {
  const minutes = Number(process.env.ADMIN_LOGIN_WINDOW_MINUTES || 15);
  return (Number.isFinite(minutes) ? Math.min(Math.max(minutes, 1), 120) : 15) * 60 * 1000;
}
function loginMaxAttempts() {
  const max = Number(process.env.ADMIN_LOGIN_MAX_ATTEMPTS || 5);
  return Number.isFinite(max) ? Math.min(Math.max(Math.floor(max), 3), 30) : 5;
}
function loginKey(req) {
  return String(req.ip || req.socket?.remoteAddress || "unknown");
}
function attemptState(req) {
  const key = loginKey(req);
  const now = Date.now();
  const state = loginAttempts.get(key);
  if (!state || now - state.startedAt >= loginWindowMs()) {
    const fresh = { count: 0, startedAt: now };
    loginAttempts.set(key, fresh);
    return { key, state: fresh };
  }
  return { key, state };
}
function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""));
  const right = Buffer.from(String(b || ""));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function requireAuth(req, res, next) {
  const principal = staffPrincipal(req);
  if (!principal) return res.status(401).json({ success:false, error:"Unauthorized" });
  req.staff = principal;
  next();
}
function requirePermission(permission){ return (req,res,next)=> can(req.staff,permission)?next():res.status(403).json({success:false,error:"Forbidden",required:permission}); }

// ─── LOGIN ───
router.post("/verify-google-password", (req, res) => {
  if (!adminGoogle.isAllowedRequest(req)) return res.status(401).json({ success:false, error:"Đăng nhập bằng Gmail admin được cấp quyền trước." });
  if (!adminGoogle.passwordConfigured()) return res.status(503).json({ success:false, error:"Chưa cấu hình mật khẩu admin bổ sung trên server (ADMIN_GOOGLE_PASSWORD, tối thiểu 12 ký tự)." });
  const { key, state } = attemptState(req);
  if (state.count >= loginMaxAttempts()) {
    const retryAfter = Math.max(1, Math.ceil((loginWindowMs() - (Date.now() - state.startedAt)) / 1000));
    res.set("Retry-After", String(retryAfter));
    return res.status(429).json({ success:false, error:"Thử sai quá nhiều lần. Hãy đợi rồi thử lại.", retryAfterSeconds:retryAfter });
  }
  const password = String(req.body?.password || "");
  if (!safeEqual(password, process.env.ADMIN_GOOGLE_PASSWORD)) {
    state.count += 1;
    loginAttempts.set(key, state);
    try { require('../services/runtime-logger').write('warn','admin_second_factor_failed',{ip:loginKey(req),attempt:state.count}); } catch (_) {}
    return res.status(401).json({ success:false, error:"Mật khẩu admin chưa đúng." });
  }
  if (!req.session) return res.status(500).json({ success:false, error:"Phiên đăng nhập không khả dụng. Hãy đăng nhập lại." });
  loginAttempts.delete(key);
  req.session.adminSecondFactor = { email:adminGoogle.normalizeEmail(req.user.email), verifiedAt:Date.now() };
  req.session.save(err => {
    if (err) return res.status(500).json({ success:false, error:"Không lưu được phiên bảo mật. Hãy thử đăng nhập lại." });
    require("../services/operational-monitor").audit("admin_second_factor_verified",{actor:adminGoogle.normalizeEmail(req.user.email),role:"admin",target:"admin-panel"});
    return res.json({success:true,role:"admin",username:adminGoogle.normalizeEmail(req.user.email)});
  });
});

router.post("/login", (req, res) => {
  if (!staffAccess.passwordLoginEnabled()) return res.status(404).json({ success:false, error:"Not found", code:"ADMIN_PASSWORD_LOGIN_DISABLED" });
  const { key, state } = attemptState(req);
  if (state.count >= loginMaxAttempts()) {
    const retryAfter = Math.max(1, Math.ceil((loginWindowMs() - (Date.now() - state.startedAt)) / 1000));
    res.set("Retry-After", String(retryAfter));
    return res.status(429).json({ success: false, error: "Đăng nhập sai quá nhiều lần. Hãy thử lại sau.", retryAfterSeconds: retryAfter });
  }

  const { username, password } = req.body || {};
  const db = readDB();

  // v69: .env luôn thắng db.json. Nếu đổi ADMIN_USERNAME/ADMIN_PASSWORD
  // rồi restart server, đăng nhập được ngay, không cần sửa db.json thủ công.
  const envAdmin = envAdminCredentials();
  const expected = envAdmin || db.admin || {};

  const support = supportCredentials();
  if (support && safeEqual(username, support.username) && safeEqual(password, support.password)) {
    loginAttempts.delete(key);
    const token = makeToken();
    sessions.add(token,{role:"support",username:support.username,permissions:ROLE_PERMISSIONS.support});
    staffAccess.setCookie(res, token);
    require("../services/operational-monitor").audit("staff_login",{actor:support.username,role:"support",target:"admin-panel"});
    return res.json({success:true,token,role:"support",username:support.username,permissions:ROLE_PERMISSIONS.support});
  }

  if (safeEqual(username, expected.username) && safeEqual(password, expected.password)) {
    loginAttempts.delete(key);
    if (envAdmin) {
      const nextAdmin = adminFromEnv();
      if (!db.admin || db.admin.username !== nextAdmin.username || db.admin.password !== nextAdmin.password || db.admin.source !== "env") {
        db.admin = nextAdmin;
        writeDB(db);
      }
    }
    const token = makeToken();
    sessions.add(token,{role:"admin",username:String(username||"admin"),permissions:ROLE_PERMISSIONS.admin});
    staffAccess.setCookie(res, token);
    require("../services/operational-monitor").audit("staff_login",{actor:String(username||"admin"),role:"admin",target:"admin-panel"});
    return res.json({ success: true, token, role:"admin", username:String(username||"admin"), permissions:ROLE_PERMISSIONS.admin, adminSource: envAdmin ? "env" : (db.admin && db.admin.source) || "db" });
  }

  state.count += 1;
  loginAttempts.set(key, state);
  try { require('../services/runtime-logger').write('warn','admin_login_failed',{ip:loginKey(req),username:String(username||'').slice(0,80),attempt:state.count}); } catch (_) {}
  res.status(401).json({
    success: false,
    error: "Sai tài khoản hoặc mật khẩu",
    hint: envAdmin
      ? "Server đang dùng ADMIN_USERNAME/ADMIN_PASSWORD trong file .env hoặc Environment Variables. Sửa .env xong phải Ctrl+C rồi npm start lại."
      : "Chưa thấy ADMIN_USERNAME/ADMIN_PASSWORD trong .env, server đang dùng admin trong db.json."
  });
});

// ─── LOGOUT ───
router.post("/logout", (req, res) => {
  const principal = staffPrincipal(req);
  const allowedGoogleAdmin = adminGoogle.isAllowedRequest(req);
  const token = staffAccess.tokenFromRequest(req);
  if (token) sessions.delete(token);
  staffAccess.clearCookie(res);
  if (((principal && principal.authType === "google") || allowedGoogleAdmin) && typeof req.logout === "function") {
    return req.logout((err) => {
      if (err) return res.status(500).json({ success:false, error:"Không đăng xuất được phiên Google." });
      if (req.session && typeof req.session.destroy === "function") {
        return req.session.destroy(() => res.json({ success:true, googleLoggedOut:true }));
      }
      return res.json({ success:true, googleLoggedOut:true });
    });
  }
  res.json({ success: true });
});

// ─── CHANGE PASSWORD ───
router.post("/change-password", requireAuth, requirePermission("*"), (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 10) {
    return res.status(400).json({ success: false, error: "Mật khẩu mới quá ngắn (tối thiểu 10 ký tự)" });
  }
  const db = readDB();
  if (envAdminCredentials()) {
    return res.status(400).json({
      success: false,
      error: "Mật khẩu admin đang lấy từ .env/Environment Variables. Hãy đổi ADMIN_PASSWORD trong .env rồi restart server."
    });
  }
  if (currentPassword !== db.admin.password) {
    return res.status(401).json({ success: false, error: "Mật khẩu hiện tại không đúng" });
  }
  db.admin.password = newPassword;
  db.admin.mustChangePassword = false;
  delete db.admin.generatedAt;
  writeDB(db);
  res.json({ success: true });
});

// Everything below requires a valid staff session
router.use(requireAuth);
router.get("/me", (req,res)=>res.json({success:true,role:req.staff.role,username:req.staff.username,permissions:req.staff.permissions||[],authType:req.staff.authType||'password'}));
// Support is deliberately read-only except private support notes. Financial, backup, maintenance and account mutations are admin-only.
router.use((req,res,next)=>{
  if(req.staff.role==="admin") return next();
  if(req.staff.role!=="support") return res.status(403).json({success:false,error:"Forbidden"});
  if(req.method==="GET"){
    const ok=[/^\/stats$/, /^\/users(?:\/[^/]+)?$/, /^\/ops\/errors$/, /^\/support\/users\/[^/]+$/].some(r=>r.test(req.path));
    return ok?next():res.status(403).json({success:false,error:"Support không có quyền xem mục này."});
  }
  if(req.method==="POST" && /^\/support\/users\/[^/]+\/note$/.test(req.path)) return next();
  return res.status(403).json({success:false,error:"Support chỉ có quyền hỗ trợ, không được thay đổi tài chính/hệ thống."});
});

// ─── PROTECTED TOP-UP PROOFS ───
router.get("/proofs/:filename", (req, res) => {
  const filename = path.basename(String(req.params.filename || ""));
  if (!/^proof_[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(filename)) {
    return res.status(400).json({ success: false, error: "Tên file không hợp lệ." });
  }
  const full = path.join(storageCfg.PROOFS_DIR, filename);
  if (!full.startsWith(path.resolve(storageCfg.PROOFS_DIR) + path.sep) && path.resolve(full) !== path.resolve(storageCfg.PROOFS_DIR, filename)) {
    return res.status(400).json({ success: false, error: "Đường dẫn không hợp lệ." });
  }
  if (!fs.existsSync(full)) return res.status(404).json({ success: false, error: "Không tìm thấy ảnh." });
  res.set("Cache-Control", "private, no-store");
  res.set("Content-Disposition", `inline; filename="${filename}"`);
  return res.sendFile(path.resolve(full));
});

// ─── SUPPORT CONSOLE ───
router.get("/support/users/:userId", (req,res)=>{
  const db=readDB(), id=String(req.params.userId||""); const u=db.users[id];
  if(!u) return res.status(404).json({success:false,error:"User not found"});
  const jobs=(db.jobs||[]).filter(x=>x.userId===id).sort((a,b)=>new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0,20);
  const errors=(db.errorLog||[]).filter(e=>String(e.path||"").includes(id)).slice(-10).reverse();
  const notes=(db.supportNotes||[]).filter(n=>n.userId===id).slice(-20).reverse();
  res.json({success:true,user:{id,name:u.name||id,email:u.email||"",loginType:u.loginType||"",createdAt:u.createdAt||null,lastActive:u.lastActive||null,balance:u.balance||0,subscription:normalizeSubscription(u)},jobs:jobs.map(j=>({id:j.id,status:j.status,modelTitle:j.modelTitle,createdAt:j.createdAt,completedAt:j.completedAt,error:j.error?String(j.error).slice(0,240):""})),errors,notes});
});
router.post("/support/users/:userId/note", (req,res)=>{
  const db=readDB(), id=String(req.params.userId||""); if(!db.users[id]) return res.status(404).json({success:false,error:"User not found"});
  const text=String(req.body?.note||"").trim().slice(0,500); if(!text)return res.status(400).json({success:false,error:"Ghi chú trống."});
  db.supportNotes=db.supportNotes||[]; const row={id:"note_"+Date.now(),userId:id,note:text,actor:req.staff.username,role:req.staff.role,createdAt:new Date().toISOString()}; db.supportNotes.push(row); if(db.supportNotes.length>1000)db.supportNotes=db.supportNotes.slice(-1000); writeDB(db);
  require("../services/operational-monitor").audit("support_note",{actor:req.staff.username,role:req.staff.role,target:id,note:text}); res.json({success:true,note:row});
});

// ─── STATS ───
router.get("/dashboard", (req,res) => { res.json(require("../services/admin-dashboard").dashboard(readDB())); });

router.get("/stats", (req, res) => {
  const db = readDB();
  const totalUsers = Object.keys(db.users).filter(id => id !== "guest").length;
  const approvedRequests = (db.requests || []).filter(r => r.status === "approved");
  const totalCoinsIssued = approvedRequests.reduce((sum, r) => sum + (r.coins || 0), 0);
  const totalRevenue = approvedRequests.reduce((sum, r) => sum + (r.amount || 0), 0);
  const pending = (db.requests || []).filter(r => r.status === "pending").length;
  const jobs = db.jobs || [];
  const downloads = db.downloads || [];
  const vietsubs = db.vietsubs || [];
  const usage = db.usage || [];
  const startDay = new Date(); startDay.setHours(0,0,0,0);
  const startMonth = new Date(startDay.getFullYear(), startDay.getMonth(), 1);
  const after = (iso, start) => new Date(iso || 0).getTime() >= start.getTime();
  const apiCostToday = usage.filter(r => after(r.createdAt, startDay)).reduce((sum, r) => sum + (Number(r.apiCostUsdEstimate) || 0), 0)
    + jobs.filter(j => j.engine === "real" && after(j.createdAt, startDay)).reduce((sum, j) => sum + (Number(j.apiCostUsdEstimate) || 0), 0);
  const apiCostMonth = usage.filter(r => after(r.createdAt, startMonth)).reduce((sum, r) => sum + (Number(r.apiCostUsdEstimate) || 0), 0)
    + jobs.filter(j => j.engine === "real" && after(j.createdAt, startMonth)).reduce((sum, j) => sum + (Number(j.apiCostUsdEstimate) || 0), 0);
  res.json({
    totalUsers, totalCoinsIssued, totalRevenue, pending,
    totalJobs: jobs.length,
    totalDownloads: downloads.length,
    totalVietsubs: vietsubs.length,
    apiCostToday: Math.round(apiCostToday * 100) / 100,
    apiCostMonth: Math.round(apiCostMonth * 100) / 100
  });
});


// ─── DEPLOY STATUS: kiểm tra .env + database/storage production ─────────────
router.get("/deploy-status", (req, res) => {
  const { buildDeployStatus } = require("../services/deploy-status");
  res.json(buildDeployStatus());
});

// ─── API STATUS: kiểm tra các API key đã cấu hình/chưa ──────────────────────

// ─── DOWNLOADER STATUS: kiểm tra yt-dlp/ffmpeg cho tải video ───────────────
router.get("/downloader-status", (req, res) => {
  const tools = require("../services/downloader-tools");
  const diag = tools.status();
  res.json({
    success: true,
    ...diag,
    message: diag.ready ? "Downloader OK" : tools.missingToolsMessage(diag)
  });
});


// ─── USAGE LIMITS: ngân sách/lượt API tháng/ngày ─────────────────────────────
router.get("/usage-limits", (req, res) => {
  const usageLimits = require("../services/usage-limits");
  const db = readDB();
  res.json({ success: true, ...usageLimits.summary(db) });
});

router.get("/api-status", (req, res) => {
  const ai = require("../services/ai-providers");
  const providers = ai.listProviders(true).map(p => ({
    id: p.id,
    label: p.label,
    website: p.website,
    mode: p.mode,
    configured: !!p.configured,
    envKey: (ai.PROVIDERS[p.id] && ai.PROVIDERS[p.id].envKey) || "",
    capabilities: Object.keys(p.capabilities || {}),
    modelCount: Object.values(p.capabilities || {}).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0)
  }));
  providers.push({
    id: "elevenlabs",
    label: "ElevenLabs",
    website: "https://elevenlabs.io/app/developers",
    mode: "sync",
    configured: Boolean(String(process.env.ELEVENLABS_API_KEY || "").trim()),
    envKey: "ELEVENLABS_API_KEY",
    capabilities: ["tts"],
    modelCount: 1
  });
  const configured = providers.filter(p => p.configured).length;
  res.json({
    success: true,
    demoMode: configured === 0,
    configured,
    total: providers.length,
    providers,
    notes: configured === 0
      ? "Chưa có API key AI. User tạo job sẽ chạy demo và không trừ Coin."
      : "Một số API đã được cấu hình. Model thuộc provider có key sẽ chạy thật."
  });
});

// ─── LIST ALL REQUESTS ───
router.get("/requests", (req, res) => {
  const db = readDB();
  const status = req.query.status;
  let requests = db.requests.map(r => {
    const u = db.users[r.userId] || {};
    return { ...r, userName: r.userName || u.name || r.userId, userEmail: r.userEmail || u.email || "", userAvatar: r.userAvatar || u.avatar || "" };
  });
  if (status) requests = requests.filter(r => r.status === status);
  requests = requests.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ requests });
});

// ─── APPROVE ───
router.post("/requests/:id/approve", (req, res) => {
  const db = readDB();
  const request = db.requests.find(r => r.id === req.params.id);
  if (!request) return res.status(404).json({ success: false, error: "Request not found" });
  if (request.status !== "pending") {
    return res.status(400).json({ success: false, error: "Request already processed" });
  }
  const { grantTopup } = require("../services/topup-grant");
  const result = grantTopup(db, request);
  writeDB(db);
  res.json({ success: true, request, newBalance: result.newBalance, referralBonus: result.referralBonus });
});

// ─── REJECT ───
router.post("/requests/:id/reject", (req, res) => {
  const db = readDB();
  const request = db.requests.find(r => r.id === req.params.id);
  if (!request) return res.status(404).json({ success: false, error: "Request not found" });
  if (request.status !== "pending") {
    return res.status(400).json({ success: false, error: "Request already processed" });
  }
  request.status = "rejected";
  request.rejectedAt = new Date().toISOString();
  request.rejectReason = req.body.reason || "";
  writeDB(db);
  res.json({ success: true, request });
});

// ─── LIST ALL USERS ───
router.get("/users", (req, res) => {
  const db = readDB();
  // Count how many users joined under each referral code
  const refCounts = {};
  for (const uid in db.users) {
    const by = (db.users[uid].referredBy || "").toLowerCase();
    if (by) refCounts[by] = (refCounts[by] || 0) + 1;
  }
  const users = Object.entries(db.users).filter(([id]) => id !== "guest").map(([id, u]) => {
    const userRequests = db.requests.filter(r => r.userId === id);
    const lastRequest = userRequests.sort((a,b)=> new Date(b.createdAt)-new Date(a.createdAt))[0];
    const aff = u.affiliate || { earnings: 0, withdrawable: 0, referredCount: 0 };
    const code = (u.referralCode || "").toLowerCase();
    const downloads = (db.downloads || []).filter(d => d.userId === id);
    const jobs = (db.jobs || []).filter(j => j.userId === id);
    const vietsubs = (db.vietsubs || []).filter(v => v.userId === id);
    const usage = (db.usage || []).filter(x => x.userId === id);
    return {
      id,
      name: u.name || id,
      email: u.email || "",
      avatar: u.avatar || "",
      balance: u.balance || 0,
      loginType: u.loginType || "demo",
      createdAt: u.createdAt || null,
      lastActive: u.lastActive || null,
      totalRequests: userRequests.length,
      pendingRequests: userRequests.filter(r => r.status === "pending").length,
      lastRequest: lastRequest ? { coins: lastRequest.coins, kind: lastRequest.kind || 'coin', packageLabel: lastRequest.packageLabel || '', status: lastRequest.status, createdAt: lastRequest.createdAt } : null,
      subscription: normalizeSubscription(u),
      referralCode: u.referralCode || "",
      referredBy: u.referredBy || null,
      activity: {
        downloads: downloads.length,
        jobs: jobs.length,
        vietsubs: vietsubs.length,
        ttsChars: usage.filter(x => x.type === "tts").reduce((sum, x) => sum + (Number(x.chars) || 0), 0),
        apiCostUsdEstimate: Math.round(usage.reduce((sum, x) => sum + (Number(x.apiCostUsdEstimate) || 0), 0) * 10000) / 10000
      },
      affiliate: {
        earnings: aff.earnings || 0,
        withdrawable: aff.withdrawable || 0,
        referredCount: refCounts[code] || 0
      }
    };
  });
  // Sort by lastActive desc
  users.sort((a, b) => new Date(b.lastActive || 0) - new Date(a.lastActive || 0));
  res.json({ users });
});

// ─── GET SINGLE USER ───
router.get("/users/:userId", (req, res) => {
  const db = readDB();
  const userId = req.params.userId;
  const u = db.users[userId];
  if (!u) return res.status(404).json({ success: false, error: "User not found" });
  const userRequests = (db.requests || [])
    .filter(r => r.userId === userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const downloads = (db.downloads || []).filter(d => d.userId === userId).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  const jobs = (db.jobs || []).filter(j => j.userId === userId).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  const vietsubs = (db.vietsubs || []).filter(v => v.userId === userId).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  const usage = (db.usage || []).filter(x => x.userId === userId).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  const totals = {
    topupVnd: userRequests.filter(r => r.status === "approved" && !r.isAdminAdjust).reduce((s, r) => s + (Number(r.amount) || 0), 0),
    topupCoins: userRequests.filter(r => r.status === "approved").reduce((s, r) => s + (Number(r.coins) || 0), 0),
    downloads: downloads.length,
    downloadCoins: downloads.filter(d => d.status === "done").reduce((s, d) => s + (Number(d.coinCost) || 0), 0),
    jobs: jobs.length,
    realJobs: jobs.filter(j => j.engine === "real").length,
    vietsubs: vietsubs.length,
    ttsChars: usage.filter(x => x.type === "tts").reduce((s, x) => s + (Number(x.chars) || 0), 0),
    apiCostUsdEstimate: Math.round((usage.reduce((s, x) => s + (Number(x.apiCostUsdEstimate) || 0), 0) + jobs.reduce((s, j) => s + (Number(j.apiCostUsdEstimate) || 0), 0)) * 10000) / 10000
  };
  res.json({
    id: userId,
    ...u,
    subscription: normalizeSubscription(u),
    totals,
    requests: userRequests,
    downloads: downloads.slice(0, 30),
    jobs: jobs.slice(0, 30),
    vietsubs: vietsubs.slice(0, 30),
    usage: usage.slice(0, 30)
  });
});

// ─── ADJUST USER COINS (Admin manually add/deduct) ───
router.post("/users/:userId/adjust-coins", (req, res) => {
  const { amount, reason, confirmation } = req.body || {};
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount === 0) return res.status(400).json({success:false,error:"amount phải là số khác 0"});
  if (Math.abs(amount) > Number(process.env.ADMIN_COIN_ADJUST_MAX || 100000)) return res.status(400).json({success:false,error:"Vượt giới hạn điều chỉnh Coin cho một giao dịch."});
  if (String(reason||"").trim().length < 4) return res.status(400).json({success:false,error:"Bắt buộc nhập lý do điều chỉnh Coin."});
  if (String(confirmation||"").trim().toUpperCase() !== "CONFIRM") return res.status(400).json({success:false,error:"Cần confirmation=CONFIRM cho thao tác Coin."});
  const db = readDB();
  const user = getUser(db, req.params.userId);
  const before = user.balance;
  user.balance = Math.max(0, user.balance + amount);
  const actualDelta = user.balance - before;
  const adjId = "adj_" + Date.now();

  // Record in requests as admin adjustment
  db.requests.push({
    id: adjId,
    userId: req.params.userId,
    coins: actualDelta,
    amount: 0,
    transactionRef: "ADMIN_ADJUST",
    note: reason || "Admin điều chỉnh",
    status: "approved",
    approvedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    isAdminAdjust: true
  });
  ledger.recordCoin(db, {
    userId: req.params.userId,
    delta: actualDelta,
    feature: "coin",
    type: "admin_adjust",
    sourceId: adjId,
    title: actualDelta >= 0 ? "Admin cộng Coin" : "Admin trừ Coin",
    note: reason || "Admin điều chỉnh",
    balanceBefore: before,
    balanceAfter: user.balance,
  });

  writeDB(db);
  require("../services/operational-monitor").audit("adjust_coins", { actor:req.staff.username, role:req.staff.role, target: req.params.userId, amount:actualDelta, note: reason || "Admin điều chỉnh Coin" });
  res.json({ success: true, before, after: user.balance, userId: req.params.userId });
});

// ─── AFFILIATE PAYOUT (mark commission as paid out) ───
router.post("/users/:userId/affiliate/payout", (req, res) => {
  const db = readDB();
  const user = db.users[req.params.userId];
  if (!user) return res.status(404).json({ success: false, error: "User not found" });
  user.affiliate = user.affiliate || { earnings: 0, withdrawable: 0, referredCount: 0 };
  const amount = user.affiliate.withdrawable || 0;
  if (amount <= 0) {
    return res.status(400).json({ success: false, error: "Không có hoa hồng khả dụng để chi trả." });
  }
  user.affiliate.withdrawable = 0; // mark as paid; total earnings kept for history
  db.affiliatePayouts = db.affiliatePayouts || [];
  db.affiliatePayouts.push({
    userId: req.params.userId,
    name: user.name || req.params.userId,
    coins: amount,
    note: (req.body && req.body.note) || "",
    at: new Date().toISOString()
  });
  writeDB(db);
  res.json({ success: true, paid: amount, userId: req.params.userId });
});
router.delete("/users/:userId", (req, res) => {
  const db = readDB();
  if (!db.users[req.params.userId]) {
    return res.status(404).json({ success: false, error: "User not found" });
  }
  delete db.users[req.params.userId];
  // Also remove their requests
  db.requests = db.requests.filter(r => r.userId !== req.params.userId);
  writeDB(db);
  res.json({ success: true });
});

// ─── RÚT TIỀN: danh sách / duyệt / từ chối ───────────────────────────────
router.get("/withdrawals", (req, res) => {
  const db = readDB();
  const status = req.query.status;
  let list = (db.withdrawals || []).slice();
  if (status) list = list.filter(w => w.status === status);
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ success: true, withdrawals: list });
});

router.post("/withdrawals/:id/approve", (req, res) => {
  const db = readDB();
  const wd = (db.withdrawals || []).find(w => w.id === req.params.id);
  if (!wd) return res.status(404).json({ success: false, error: "Không tìm thấy yêu cầu." });
  if (wd.status !== "pending") return res.status(400).json({ success: false, error: "Yêu cầu đã được xử lý." });
  wd.status = "approved";
  wd.processedAt = new Date().toISOString();
  // Đã giữ tiền lúc tạo yêu cầu → duyệt = đã chi, ghi nhận vào lịch sử chi trả
  db.affiliatePayouts = db.affiliatePayouts || [];
  db.affiliatePayouts.push({ userId: wd.userId, amount: wd.amount, bank: wd.bank, withdrawalId: wd.id, at: wd.processedAt });
  writeDB(db);
  res.json({ success: true, withdrawal: wd });
});

router.post("/withdrawals/:id/reject", (req, res) => {
  const db = readDB();
  const wd = (db.withdrawals || []).find(w => w.id === req.params.id);
  if (!wd) return res.status(404).json({ success: false, error: "Không tìm thấy yêu cầu." });
  if (wd.status !== "pending") return res.status(400).json({ success: false, error: "Yêu cầu đã được xử lý." });
  wd.status = "rejected";
  wd.processedAt = new Date().toISOString();
  wd.reason = (req.body && req.body.reason) || "";
  // Hoàn lại xu khả dụng cho user
  const u = db.users[wd.userId];
  if (u) { u.affiliate = u.affiliate || { earnings: 0, withdrawable: 0, referredCount: 0 };
           u.affiliate.withdrawable += wd.amount; }
  writeDB(db);
  res.json({ success: true, withdrawal: wd });
});

// ─── CẤU HÌNH: thưởng xu khi giới thiệu thành công + mức rút tối thiểu ──────
router.get("/settings", (req, res) => {
  const db = readDB();
  if (!db.settings) db.settings = {};
  const s = db.settings;
  res.json({ success: true, settings: {
    referralSignupBonus: typeof s.referralSignupBonus === "number" ? s.referralSignupBonus : 0,
    minWithdraw: typeof s.minWithdraw === "number" ? s.minWithdraw : 80,
  }});
});

router.post("/settings", (req, res) => {
  const db = readDB();
  if (!db.settings) db.settings = {};
  if (req.body.referralSignupBonus != null) {
    const v = parseFloat(req.body.referralSignupBonus);
    if (Number.isFinite(v) && v >= 0) db.settings.referralSignupBonus = v;
  }
  if (req.body.minWithdraw != null) {
    const v = parseInt(req.body.minWithdraw, 10);
    if (Number.isFinite(v) && v >= 0) db.settings.minWithdraw = v;
  }
  writeDB(db);
  res.json({ success: true, settings: db.settings });
});

// ─── Cộng/trừ SỐ DƯ KHẢ DỤNG (affiliate withdrawable) — để test rút hoặc chỉnh tay ──
router.post("/users/:userId/affiliate/adjust", (req, res) => {
  const db = readDB();
  const user = db.users[req.params.userId];
  if (!user) return res.status(404).json({ success: false, error: "User not found" });
  const amount = parseFloat(req.body.amount);
  if (!Number.isFinite(amount)) return res.status(400).json({ success: false, error: "Số xu không hợp lệ" });
  user.affiliate = user.affiliate || { earnings: 0, withdrawable: 0, referredCount: 0 };
  user.affiliate.withdrawable = Math.max(0, (user.affiliate.withdrawable || 0) + amount);
  if (amount > 0) user.affiliate.earnings = (user.affiliate.earnings || 0) + amount;
  writeDB(db);
  res.json({ success: true, withdrawable: user.affiliate.withdrawable });
});

// ─── RESET THỐNG KÊ: đưa "Coin đã cấp" & "Doanh thu" về 0 cho dễ nhìn ──────────
// Lưu ý: KHÔNG đụng tới số dư coin của người dùng. Chỉ chuyển các yêu cầu đã xử lý
// (đã duyệt/từ chối) vào kho lưu trữ để bảng thống kê hiển thị lại từ đầu.
router.post("/reset-stats", (req, res) => {
  const db = readDB();
  db.requestsArchive = db.requestsArchive || [];
  const processed = db.requests.filter(r => r.status !== "pending");
  db.requestsArchive.push(...processed);
  db.requests = db.requests.filter(r => r.status === "pending"); // giữ lại yêu cầu đang chờ
  // (tuỳ chọn) reset thống kê tải video & rút tiền đã xử lý
  if (req.body && req.body.includeDownloads) db.downloads = (db.downloads || []).filter(d => d.status === "running");
  writeDB(db);
  res.json({ success: true, archived: processed.length });
});


// ─── v2.37 OPERATIONS / ANALYTICS ──────────────────────────────────────────
router.get("/ops/overview", async (req, res) => {
  const ops = require("../services/operational-monitor");
  const cache = require("../services/cache");
  const result = await cache.withCache("admin:ops:overview", Math.max(2,Number(process.env.ADMIN_OVERVIEW_CACHE_SECONDS||5)), async()=>{
    const db = readDB(); const audit = ops.coinAudit(db, 30);
    const production = await require("../services/production-monitor").collect();
    return {success:true,health:ops.health(),production,analytics:ops.analytics(db),coinAudit:audit.summary,recentErrors:ops.listErrors(8),adminAudit:(db.adminAudit||[]).slice().sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,12)};
  });
  res.setHeader("X-QTB-Cache", result.hit ? "HIT" : "MISS"); res.json({...result.value,cache:{backend:result.backend,hit:result.hit}});
});
router.get("/ops/production", async (req,res) => {
  const monitor=require("../services/production-monitor");
  const snapshot=await monitor.collect(String(req.query.force||'')==='1');
  res.json({success:true,snapshot,history:monitor.getHistory()});
});
router.get("/ops/errors", (req, res) => {
  const ops = require("../services/operational-monitor");
  res.json({ success: true, errors: ops.listErrors(req.query.limit || 100) });
});
router.post("/ops/errors/:id/resolve", (req, res) => {
  const ops = require("../services/operational-monitor");
  const ok = ops.resolveError(String(req.params.id || ""));
  if (!ok) return res.status(404).json({ success:false, error:"Không tìm thấy lỗi." });
  ops.audit("resolve_error", { target: req.params.id, note: "Đánh dấu lỗi đã xử lý" });
  res.json({ success:true });
});
router.get("/coin-audit", (req, res) => {
  const ops = require("../services/operational-monitor");
  res.json({ success:true, ...ops.coinAudit(readDB(), req.query.limit || 100) });
});

// ─── v2.38 BACKUP / RECOVERY / MAINTENANCE ────────────────────────────────
router.get("/ops/recovery", (req, res) => {
  const backups = require("../services/backup-manager");
  const maintenance = require("../services/maintenance");
  const runtimeLog = require("../services/runtime-logger");
  res.json({ success:true, maintenance: maintenance.state(), integrity: backups.integrityCheck(), backups: backups.listBackups(20), logs: runtimeLog.listFiles() });
});
router.post("/ops/backups", (req, res) => {
  try {
    const backups = require("../services/backup-manager");
    const row = backups.createBackup({ reason: String(req.body?.reason || "admin-manual").slice(0,80), retain: Number(process.env.BACKUP_RETENTION_DAYS || 14) });
    require("../services/operational-monitor").audit("create_backup", { target: row.name, note: row.reason });
    res.json({ success:true, backup:row });
  } catch (e) { res.status(400).json({ success:false, error:e.message || "Không tạo được backup." }); }
});
router.get('/ops/disaster-recovery', (req,res)=>{ const dr=require('../services/disaster-recovery'); res.json({success:true,snapshots:dr.list(30)}); });
router.post('/ops/disaster-recovery', (req,res)=>{ try{const dr=require('../services/disaster-recovery');const row=dr.create({reason:String(req.body?.reason||'admin-manual').slice(0,80)});require('../services/operational-monitor').audit('create_dr_snapshot',{target:row.name,note:row.reason});res.json({success:true,snapshot:row});}catch(e){res.status(400).json({success:false,error:e.message||'Không tạo được DR snapshot.'});} });
router.post('/ops/disaster-recovery/:name/restore', (req,res)=>{ try{const dr=require('../services/disaster-recovery');const row=dr.restore(req.params.name,{confirmation:req.body?.confirmation});require('../services/operational-monitor').audit('restore_dr_snapshot',{target:row.restored,note:`Safety: ${row.safetySnapshot}`});res.json({success:true,...row});}catch(e){res.status(400).json({success:false,error:e.message||'Không restore được DR snapshot.'});} });

router.post("/ops/backups/:name/restore", (req, res) => {
  try {
    const backups = require("../services/backup-manager");
    const result = backups.restoreBackup(req.params.name, { confirmation: req.body?.confirmation });
    require("../services/operational-monitor").audit("restore_backup", { target: result.restored, note: `Safety backup: ${result.safetyBackup}` });
    res.json({ success:true, ...result, restartRecommended:true });
  } catch (e) { res.status(400).json({ success:false, error:e.message || "Không restore được backup." }); }
});
router.post("/ops/maintenance", (req, res) => {
  const maintenance = require("../services/maintenance");
  const state = maintenance.setState(!!req.body?.enabled, req.body?.message);
  require("../services/operational-monitor").audit("maintenance_mode", { target: state.enabled ? "enabled" : "disabled", note: state.message });
  res.json({ success:true, maintenance:state });
});
router.get("/ops/integrity", (req,res) => {
  const result=require("../services/backup-manager").integrityCheck();
  res.status(result.ok?200:500).json({success:result.ok,...result});
});
router.get("/ops/retention", (req,res)=>{ const r=require("../services/job-retention"); res.json({success:true,plan:r.plan()}); });
router.post("/ops/retention/run", (req,res)=>{ if(String(req.body?.confirmation||'').toUpperCase()!=='CONFIRM') return res.status(400).json({success:false,error:'Cần confirmation=CONFIRM.'}); const r=require("../services/job-retention"); const summary=r.sweep(); require("../services/operational-monitor").audit("retention_sweep",{actor:req.staff.username,target:"48h",note:JSON.stringify(summary).slice(0,300)}); res.json({success:true,summary}); });
router.get("/ops/worker", async (req,res)=>{ const remote=require("../services/remote-media-worker"); const config=remote.configuration(); const health=config.enabled?await remote.health():{ok:false,disabled:true}; res.status(config.ok?200:503).json({success:config.ok,config,health}); });

// ─── v2.41 GROWTH / CAMPAIGNS ───────────────────────────────────────────────
router.get("/growth/campaigns", (req,res)=>{
  const growth=require("../services/growth-lifecycle");
  const db=readDB();
  res.json({success:true,coupons:growth.campaignStats(db),events:(db.growthEvents||[]).slice().sort((a,b)=>new Date(b.at||0)-new Date(a.at||0)).slice(0,100)});
});
router.post("/growth/coupons", (req,res)=>{
  try {
    const growth=require("../services/growth-lifecycle"); const db=readDB();
    const coupon=growth.createCoupon(db,req.body||{},req.staff.username); writeDB(db);
    require("../services/operational-monitor").audit("create_coupon",{actor:req.staff.username,role:req.staff.role,target:coupon.code});
    res.status(201).json({success:true,coupon});
  } catch(e){ res.status(400).json({success:false,error:e.message||"Không tạo được coupon."}); }
});
router.post("/growth/coupons/:id/toggle", (req,res)=>{
  const db=readDB(); const growth=require("../services/growth-lifecycle"); growth.ensureGrowth(db);
  const c=db.coupons.find(x=>x.id===req.params.id); if(!c) return res.status(404).json({success:false,error:"Không tìm thấy coupon."});
  c.active=req.body&&typeof req.body.active==='boolean'?req.body.active:!c.active; writeDB(db);
  res.json({success:true,coupon:growth.campaignStats(db).find(x=>x.id===c.id)});
});
router.post("/growth/expiry-scan", (req,res)=>{
  const growth=require("../services/growth-lifecycle"); const db=readDB(); const created=growth.expiryNotifications(db); if(created) writeDB(db);
  res.json({success:true,created});
});

module.exports = router;
