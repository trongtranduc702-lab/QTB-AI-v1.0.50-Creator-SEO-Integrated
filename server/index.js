const express = require("express");
const path = require("path");
const session = require("express-session");
const passport = require("passport");

const { loadEnv } = require("./services/env-loader");
loadEnv();
const storage=require("./storage");
const releaseCoreWriter=require('./services/single-writer-lock').acquire(storage.DATA_ROOT,'app');process.once('exit',releaseCoreWriter);

const topupRoutes = require("./routes/topup");
const sepayRoutes = require("./routes/sepay");
const vietsubRoutes = require("./routes/vietsub");
const userRoutes = require("./routes/users");
const adminRoutes = require("./routes/admin");
const authRoutes = require("./routes/auth");
const accountRoutes = require("./routes/account");
const jobRoutes = require("./routes/jobs");
const referralRoutes = require("./routes/referral");
const growthRoutes = require("./routes/growth");
const aiRoutes = require("./routes/ai");
const downloadRoutes = require("./routes/download");
const backgroundRoutes = require("./routes/background");
const previewRoutes  = require("./routes/preview");
const ttsRoutes      = require("./routes/tts");
const musicRoutes    = require("./routes/music");
const enhanceRoutes  = require("./routes/enhance");
const mediaJobRoutes = require("./routes/media-jobs");
const internalMediaWorkerRoutes = require("./routes/internal-media-worker");
const jobControlRoutes = require("./routes/job-control");
const video60Routes  = require("./routes/video60");
const motionRoutes   = require("./routes/motion");
const workspaceRoutes = require("./routes/workspaces");
const publicApiRoutes = require("./routes/public-api");
const enterpriseRoutes = require("./routes/enterprise");
const onboardingRoutes = require("./routes/onboarding");
const releaseRoutes = require("./routes/release");
const publishRoutes = require("./routes/publish");
const v8Routes = require("./routes/v8");
const v850Routes = require("./routes/v850");
const v860Routes = require("./routes/v860");
const storageTransferRoutes = require("./routes/storage-transfer");
const internalLifecycleRoutes = require("./routes/internal-lifecycle");
const staffAccess = require('./services/staff-access');
const adminGoogleAccess = require('./services/admin-google-access');
const privateMedia = require('./services/private-media-access');

const app = express();
const security = require('./services/security');
const ops = require('./services/operational-monitor');
const maintenance = require('./services/maintenance');
const runtimeLog = require('./services/runtime-logger');
const backupManager = require('./services/backup-manager');
const lifecycle = require('./services/lifecycle-manager');
const PORT = process.env.PORT || 3000;
const HOST = String(process.env.HOST || "").trim();
const APP_RELEASE = process.env.QTB_RELEASE || "production";
const PACKAGE_VERSION = require("../package.json").version;

const isProduction = process.env.NODE_ENV === "production";
if (isProduction) { const hops=Math.max(1,Math.min(3,Number(process.env.TRUST_PROXY_HOPS||1)||1)); app.set("trust proxy", hops); }
app.disable("x-powered-by");

app.use(security.requestId);
app.use(require('./services/support-trace').createTrace(runtimeLog.write));
app.use(lifecycle.requestTracker);
app.use(security.contentLengthGuard(Number(process.env.QTB_MAX_REQUEST_BYTES||2*1024*1024*1024)));
app.use(security.securityHeaders);
app.use(security.methodGuard);
app.use(security.fetchMetadataGuard);
app.use(security.originGuard);
app.use(security.csrfCookie);
app.use(security.csrfGuard);
app.use(ops.requestMetrics);
app.use(maintenance.middleware);

// Endpoint nhẹ cho hosting/uptime robot. Production chỉ lộ trạng thái tối thiểu.
app.get(["/healthz", "/api/health"], (req, res) => {
  if (isProduction) return res.json({ ok: true, draining:lifecycle.isDraining() });
  res.json({ ok: true, ...require("./services/build-info").buildInfo(), packageVersion: PACKAGE_VERSION, storage: storage.USING_PERSISTENT_DATA_DIR ? "persistent" : "local", dataBackend: String(process.env.DATA_BACKEND||"json"), cacheBackend: require("./services/cache").backend(), time: new Date().toISOString() });
});

app.get('/readyz', (req,res) => {
  const state=lifecycle.status();
  res.setHeader('Cache-Control','no-store');
  res.status(state.ready?200:503).json({ok:state.ready,ready:state.ready,draining:state.draining,role:process.env.QTB_NODE_ROLE||'all',version:PACKAGE_VERSION});
});

app.get("/api/build-info", (req, res) => {
  const info = require("./services/build-info").buildInfo();
  res.setHeader("Cache-Control", "no-store");
  res.json({ success: true, ...info });
});

function isPlaceholder(value) {
  const s = String(value || "").trim().toLowerCase();
  return !s || s === "..." || /changeme|change_me|your_|doi_|đổi_|vao_day|vào_đây|mat_khau|chuoi_random|chuoi_ngau_nhien/.test(s);
}
function assertProductionSecrets() {
  if (!isProduction) return;
  const role = String(process.env.QTB_NODE_ROLE || "all").trim().toLowerCase();
  const secret = String(process.env.SESSION_SECRET || "").trim();
  const adminUser = String(process.env.ADMIN_USERNAME || "").trim();
  const adminPassword = String(process.env.ADMIN_PASSWORD || "").trim();
  const googleClientId = String(process.env.GOOGLE_CLIENT_ID || "").trim();
  const googleClientSecret = String(process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const adminGoogleEmails = adminGoogleAccess.configuredEmails();
  const workerToken = String(process.env.QTB_MEDIA_WORKER_TOKEN || "").trim();
  const problems = [];
  if (isPlaceholder(secret) || secret.length < 24) problems.push("SESSION_SECRET phải là chuỗi thật dài tối thiểu 24 ký tự");
  if (role !== "worker") {
    if (adminGoogleEmails.length < 1) problems.push("ADMIN_GOOGLE_EMAILS phải chứa ít nhất 1 địa chỉ @gmail.com hợp lệ");
    if (!adminGoogleAccess.passwordConfigured()) problems.push("ADMIN_GOOGLE_PASSWORD phải được cấu hình mật khẩu thật tối thiểu 12 ký tự để bảo vệ trang quản trị");
    if (isPlaceholder(googleClientId)) problems.push("GOOGLE_CLIENT_ID chưa hợp lệ cho đăng nhập admin Google");
    if (isPlaceholder(googleClientSecret)) problems.push("GOOGLE_CLIENT_SECRET chưa hợp lệ cho đăng nhập admin Google");
    if (staffAccess.passwordLoginEnabled()) {
      if (isPlaceholder(adminUser)) problems.push("ADMIN_USERNAME chưa hợp lệ khi bật ADMIN_PASSWORD_LOGIN_ENABLED");
      if (isPlaceholder(adminPassword) || adminPassword.length < 10) problems.push("ADMIN_PASSWORD phải dài tối thiểu 10 ký tự khi bật ADMIN_PASSWORD_LOGIN_ENABLED");
    }
  }
  if (role === "worker" && (isPlaceholder(workerToken) || workerToken.length < 24)) {
    problems.push("QTB_MEDIA_WORKER_TOKEN phải dài tối thiểu 24 ký tự trên worker");
  }
  if (problems.length) throw new Error("Production config không an toàn: " + problems.join("; "));
}
assertProductionSecrets();
storage.ensureWritableDirs();

const rateLimitMaxKeys = Math.max(1000, Math.min(100000, Number(process.env.RATE_LIMIT_MAX_KEYS || 10000) || 10000));
const apiLimiter = security.createRateLimiter({ windowMs: 60_000, max: Number(process.env.API_RATE_LIMIT_PER_MINUTE || 240) || 240, maxEntries: rateLimitMaxKeys });
const heavyLimiter = security.createRateLimiter({ windowMs: 60_000, max: Number(process.env.HEAVY_RATE_LIMIT_PER_MINUTE || 40) || 40, maxEntries: rateLimitMaxKeys, message: "Tác vụ nặng đang được gọi quá nhanh. Hãy chờ một chút rồi thử lại." });
const uploadLimiter = security.createRateLimiter({ windowMs: 60_000, max: Number(process.env.UPLOAD_RATE_LIMIT_PER_MINUTE || 900) || 900, maxEntries: rateLimitMaxKeys, message: "Upload đang gửi quá nhiều phần cùng lúc. Hãy chờ một chút rồi tiếp tục." });
app.use("/api", apiLimiter);
app.use("/api/storage-transfer", uploadLimiter);
for (const route of ["/api/ai", "/api/download", "/api/vietsub", "/api/tts", "/api/music", "/api/enhance", "/api/video60", "/api/motion", "/api/background"]) {
  app.use(route, (req,res,next) => {
    // Reference report/thumbnail polling is a cheap read, not a new render request.
    // It remains covered by the general API limiter and route ownership checks.
    if (route === '/api/video60' && ['GET','HEAD'].includes(req.method) && /^\/reference-(?:jobs(?:\/|$)|ai(?:\/|$)|status\/?$)/i.test(req.path)) return next();
    if (route === '/api/video60' && ['GET','HEAD'].includes(req.method) && /^\/(?:project-session|projects|project\/|render-job\/|render-jobs)(?:.*)$/i.test(req.path)) return next();
    if (route === '/api/motion' && ['GET','HEAD'].includes(req.method) && /^\/threads-(?:projects|jobs)(?:\/|$)/i.test(req.path)) return next();
    return heavyLimiter(req,res,next);
  }, lifecycle.heavyJobGate);
}

app.use(express.json({ limit: security.safeBodyLimit(process.env.JSON_BODY_LIMIT, "20mb"), strict: true }));
app.use(express.urlencoded({ extended: false, limit: "256kb", parameterLimit: 200 }));

// Session (used by Passport for Google OAuth).
// Production dùng file store trong DATA_DIR; development vẫn dùng MemoryStore mặc định.
const sessionOptions = {
  name: isProduction ? "__Host-qtb.sid" : "qtb.sid",
  secret: process.env.SESSION_SECRET || "qtb-secret-key-change-in-prod",
  resave: false,
  saveUninitialized: false,
  rolling: true,
  proxy: isProduction,
  cookie: {
    secure: isProduction,
    httpOnly: true,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    priority: "high"
  }
};
if (isProduction) {
  const FileSessionStore = require("./services/file-session-store");
  sessionOptions.store = new FileSessionStore({
    file: path.join(storage.DATA_ROOT, "sessions.json"),
    defaultTtlMs: 7 * 24 * 60 * 60 * 1000
  });
}
app.use(session(sessionOptions));
app.use(passport.initialize());
app.use(passport.session());

// Use only the configured HTTPS origin; never derive search URLs from Host.
const seoDiscovery = require("./services/seo-discovery");
app.get("/robots.txt", (req, res) => {
  res.type("text/plain");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(seoDiscovery.robotsText());
});
app.get("/sitemap.xml", (req, res) => {
  const xml = seoDiscovery.sitemapXml();
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Cache-Control", "public, max-age=3600");
  if (!xml) return res.status(503).type("text/plain").send("Set PUBLIC_BASE_URL or APP_BASE_URL to the site's HTTPS origin to publish the sitemap.\n");
  res.type("application/xml").send(xml);
});

const positiveLimit = (value, fallback) => {
  const limit=Number(value);
  return Number.isSafeInteger(limit)&&limit>0?limit:fallback;
};
app.use('/api',require('./services/browser-api-access').accountLimiter({
  production:isProduction,
  maxEntries:rateLimitMaxKeys,
  accountPerMinute:positiveLimit(process.env.QTB_ACCOUNT_API_PER_MINUTE,180),
  heavyPerMinute:positiveLimit(process.env.QTB_ACCOUNT_HEAVY_PER_MINUTE,6),
  heavyPerDay:positiveLimit(process.env.QTB_ACCOUNT_HEAVY_PER_DAY,60),
}));
app.use('/auth/google',security.createRateLimiter({windowMs:5*60000,max:20,maxEntries:rateLimitMaxKeys}));
app.use((req,res,next)=>{
  if(req.user?.userId&&req.session){
    const now=Date.now();
    const previous=req.session.qtbDevice;
    if(now-Number(previous?.lastActiveAt||0)>=60000){
      req.session.qtbDevice={
        createdAt:Number(previous?.createdAt||now),
        lastActiveAt:now,
        ua:String(req.headers['user-agent']||'').slice(0,300),
      };
    }
  }
  next();
});

// Staff dashboard is not a public static page. Decode/normalize first so encoded aliases cannot bypass the gate.
app.use((req,res,next)=>{
  if(!['GET','HEAD'].includes(String(req.method||'').toUpperCase())) return next();
  let decoded; try { decoded=decodeURIComponent(req.path||'/'); } catch (_) { return res.status(400).end(); }
  const normalized=path.posix.normalize('/'+decoded.replace(/\\/g,'/').replace(/^\/+/, '')).toLowerCase();
  const adminPage=normalized==='/admin'||normalized==='/admin/'||normalized==='/admin.html';
  const loginPage=normalized==='/admin-login'||normalized==='/admin-login.html';
  if(adminPage){
    if(!staffAccess.principal(req)) return res.redirect(302,adminGoogleAccess.isAllowedRequest(req)?'/admin-login.html?step=password':'/');
    res.setHeader('Cache-Control','private, no-store');
    return res.sendFile(path.join(storage.PUBLIC_DIR,'admin.html'));
  }
  if(loginPage){
    if(staffAccess.principal(req)) return res.redirect(302,'/admin.html');
    if(isProduction && !staffAccess.passwordLoginEnabled() && !adminGoogleAccess.isAllowedRequest(req)) return res.redirect(302,'/');
    res.setHeader('Cache-Control','no-store');
    return res.sendFile(path.join(storage.PUBLIC_DIR,'admin-login.html'));
  }
  next();
});

// Serve static files.
// Persistent media is private in production: owner session (or staff) is required.
app.use(require('./services/creator-output-access').creatorOutputAccess(storage.DATA_ROOT));
app.use(require('./services/threads-output-access').threadsOutputAccess(storage.OUTPUTS_DIR));
app.use("/outputs", privateMedia.creatorQuickGuard);
app.use("/outputs", express.static(storage.OUTPUTS_DIR, { dotfiles: "deny", index: false, etag: true }));
app.use("/downloads", privateMedia.guard("downloads"), express.static(storage.DOWNLOADS_DIR, {
  dotfiles: "deny", index: false, etag: true,
  setHeaders(res, filePath) {
    if (/\.zip$/i.test(filePath)) {
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${path.basename(filePath)}"`);
    }
  }
}));
app.use("/previews", privateMedia.guard("previews"), express.static(storage.PREVIEWS_DIR, { dotfiles: "deny", index: false, etag: true, setHeaders(res){res.setHeader("Cache-Control","private, no-store");} }));
// Ảnh biên lai không còn public trực tiếp; admin lấy qua endpoint có Bearer token.
app.get('/edit-pro.html', (req,res)=>{
  const project=typeof req.query.project==='string'&&/^[a-f0-9]{24}$/.test(req.query.project)?req.query.project:'';
  res.redirect(302,'/video60.html'+(project?'?project='+project:''));
});
app.get('/background.html', (_req,res)=>res.redirect(302,'/vietsub.html'));
app.get('/enhance.html', (_req,res)=>res.redirect(302,'/music.html'));
app.use(express.static(storage.PUBLIC_DIR, {
  dotfiles: "deny",
  index: "index.html",
  etag: true,
  setHeaders(res, filePath) {
    if (/\.html$/i.test(filePath) || /\bsw\.js$/i.test(filePath) || /manifest\.webmanifest$/i.test(filePath)) {
      res.setHeader("Cache-Control", "no-cache");
    } else if (/\.(?:css|js|png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(filePath)) {
      res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    }
  }
}));

// Routes
app.use("/auth", authRoutes);
app.use("/auth/account", accountRoutes);
app.use("/api/topup-requests", topupRoutes);
app.use("/api/users", userRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/referral", referralRoutes);
app.use("/api/growth", growthRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/templates", require("./routes/templates").router);
app.use("/api/creator", require("./routes/creator-workspace").router);
app.use("/api/download", downloadRoutes);
app.use("/api/background", backgroundRoutes);
app.use("/api/preview",  previewRoutes);
app.use("/api/sepay", sepayRoutes);
app.use("/api/vietsub", vietsubRoutes);
app.use("/api/tts", ttsRoutes);
app.use("/api/music", musicRoutes);
app.use("/api/enhance", enhanceRoutes);
app.use("/api/media-jobs", mediaJobRoutes);
app.use("/internal/media-worker/v1", express.json({ limit:"64kb" }), internalMediaWorkerRoutes);
app.use("/internal/lifecycle/v1", express.json({ limit:"16kb" }), internalLifecycleRoutes);
app.use("/api/job-control", jobControlRoutes);
app.use("/api/video60", video60Routes);
app.use("/api/studio-hub",require("./routes/studio-hub"));
app.use("/api/motion", motionRoutes);
app.use("/api/workspaces", workspaceRoutes);
app.use("/api/v1", publicApiRoutes);
app.use("/api/enterprise", enterpriseRoutes);
app.use("/api/onboarding", onboardingRoutes);
app.use("/api/release", releaseRoutes);
app.use("/api/publish", publishRoutes);
app.use("/api/v8", v8Routes);
app.use("/api/v850", v850Routes);
app.use("/api/v860", v860Routes);
app.use("/api/storage-transfer", storageTransferRoutes);

app.use((req, res, next) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ success: false, error: "API không tồn tại." });
  next();
});
// Branded web 404 instead of Express' default HTML. API responses stay JSON above.
app.use((req, res, next) => {
  if (!['GET', 'HEAD'].includes(String(req.method || '').toUpperCase())) return next();
  const acceptsHtml = !req.headers.accept || String(req.headers.accept).includes('text/html') || String(req.headers.accept).includes('*/*');
  if (!acceptsHtml) return res.status(404).type('text/plain').send('Not Found');
  return res.status(404).sendFile(path.join(storage.PUBLIC_DIR, '404.html'));
});
app.use((err, req, res, next) => {
  const status = Number(err && err.status) || 500;
  const requestId = req.requestId || null;
  if (status >= 500) {
    console.error(`[${requestId || "request"}]`, err && err.stack ? err.stack : err);
    ops.recordError(err, req, status);
    try {
      const uid = require("./services/workspace-platform").currentUserId(req);
      require("./services/telemetry-v8").captureServerCrash(uid, err, req, status);
    } catch (_) {}
  }
  const message = isProduction && status >= 500 ? "Server gặp lỗi khi xử lý yêu cầu." : ((err && err.message) || "Server error");
  if (res.headersSent) return next(err);
  res.status(status).json({ success: false, error: message, requestId });
});

let recoverySummary = null;
let vietsubRecoverySummary = null;
try { recoverySummary = require("./services/recover-stale-jobs").recoverStaleJobs(); }
catch (e) { console.log("⚠️  Không chạy được khôi phục job sau restart: " + (e && e.message ? e.message : e)); }
try { const mediaRecovery=require('./services/recover-media-jobs').recover(); if(mediaRecovery.changed) console.log(`Media recovery: ${mediaRecovery.changed} job cũ được đóng an toàn để retry.`); } catch(e) { console.log('⚠️  Không recovery được media job: '+(e&&e.message?e.message:e)); }
try { vietsubRecoverySummary = require("./services/vietsub-background").recoverPendingJobs(); }
catch (e) { console.log("⚠️  Không khôi phục được Vietsub nền: " + (e && e.message ? e.message : e)); }
try { require('./services/job-retention').start(); }
catch (e) { console.log('⚠️  Không khởi động được kho tạm 48h: ' + (e && e.message ? e.message : e)); }
const resumableUploadGcTimer=setInterval(()=>{try{require('./services/resumable-upload').purge();}catch(_){}},60*60*1000); resumableUploadGcTimer.unref?.();
const vietsubQueueTimer = setInterval(() => {
  try { require("./services/vietsub-background").startQueuedJobs(); } catch (_) {}
}, 5000);
if (vietsubQueueTimer.unref) vietsubQueueTimer.unref();

backupManager.startAutoBackup();
try { require('./services/release-manager').startAutoUpdate(); } catch (e) { console.warn('[release-manager] auto scheduler disabled:', e.message); }
const webhookTimer=setInterval(()=>{try{const p=require('./services/api-platform');p.scanRenderEvents();p.drainDeliveries(20).catch(()=>{});}catch(_){}},15000); webhookTimer.unref?.();
const contentAutomationTimer=setInterval(()=>{try{require('./services/content-automation-v850').processDueSchedules(20);}catch(_){}},60000); contentAutomationTimer.unref?.();
runtimeLog.write('info','server_start',{version:PACKAGE_VERSION,port:Number(PORT),production:isProduction});

if (!/^(1|true|yes)$/i.test(String(process.env.QTB_EXTERNAL_WORKER||""))) {
  try { require("./services/email-delivery").start(); } catch (e) { console.warn("Email worker không khởi động:", e.message); }
} else { console.log("Background worker: external process"); }

const httpServer = app.listen(PORT, HOST || undefined, () => {
  console.log(`QTB.AI ${APP_RELEASE} (${PACKAGE_VERSION}) running at http://${HOST || "0.0.0.0"}:${PORT}`);
  console.log(`Admin panel: http://localhost:${PORT}/admin.html`);

  try {
    console.log("Storage mode: " + (storage.USING_PERSISTENT_DATA_DIR ? "persistent DATA_DIR" : "local project folders"));
    if (recoverySummary && recoverySummary.changed) console.log(`Recovery: ${recoverySummary.downloads} download, ${recoverySummary.aiJobs} AI job; đã hoàn ${recoverySummary.refundedCoins} Coin.`);
    if (vietsubRecoverySummary && vietsubRecoverySummary.found) console.log(`Vietsub nền: tìm thấy ${vietsubRecoverySummary.found}, khởi động lại ${vietsubRecoverySummary.restarted}, còn sống ${vietsubRecoverySummary.skippedAlive}.`);
    console.log("DB file: " + storage.DB_FILE);
    if (isProduction && !storage.USING_PERSISTENT_DATA_DIR) {
      console.log("\n⚠️  Production chưa đặt DATA_DIR/volume. Coin, lịch sử và output có thể mất khi redeploy/restart.\n");
    }
  } catch (e) { /* ignore */ }

  try {
    const { readDB, envAdminCredentials } = require("./data/db");
    const db = readDB(); // v69: gọi readDB ở startup để sync ADMIN_* từ .env vào db.json nếu có.
    const loadedEnv = (global.__QTB_ENV_LOADED_FILES || []).join(", ") || "không thấy .env";
    console.log("Env file: " + loadedEnv);
    if (!staffAccess.passwordLoginEnabled()) {
      console.log("Admin login: Google; " + adminGoogleAccess.configuredEmails().length + " authorized Gmail account(s). Password login disabled.");
    } else if (envAdminCredentials()) {
      console.log("Admin source: .env / Environment Variables");
      console.log("Admin username: " + process.env.ADMIN_USERNAME);
    } else {
      console.log("\n⚠️  ADMIN_PASSWORD chưa được đặt. v64+ đã chặn admin/admin123.");
      console.log("   → Đặt ADMIN_USERNAME + ADMIN_PASSWORD trong .env/hosting để đăng nhập admin.");
      if (db.admin && db.admin.mustChangePassword) {
        console.log("   → Local tạm thời: xem mật khẩu ngẫu nhiên trong " + require("./storage").DB_FILE + " tại admin.password rồi đổi lại.\n");
      }
    }
  } catch (e) {
    console.log("⚠️  Không kiểm tra được admin config: " + (e && e.message ? e.message : e));
  }
  if (!process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID === "YOUR_GOOGLE_CLIENT_ID") {
    console.log("\n⚠️  CHƯA CẤU HÌNH GOOGLE OAUTH — nút \"Đăng Nhập Gmail\" sẽ báo lỗi invalid_client.");
    console.log("   → Tạo file .env (xem .env.example) và điền GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET.");
    console.log("   → Redirect URI trên Google Console phải là: " +
      (process.env.CALLBACK_URL || `http://localhost:${PORT}/auth/google/callback`) + "\n");
  }

  try {
    const { buildDeployStatus } = require("./services/deploy-status");
    const status = buildDeployStatus();
    if (status.summary.errors || status.summary.warnings) {
      console.log(`\nDeploy check: ${status.summary.errors} lỗi, ${status.summary.warnings} cảnh báo.`);
      console.log("→ Chạy npm run check:env hoặc mở Admin > Trạng thái API để xem chi tiết.\n");
    } else {
      console.log("\nDeploy check: cấu hình ổn.\n");
    }
  } catch (e) {
    console.log("⚠️  Không chạy được deploy check: " + (e && e.message ? e.message : e));
  }
});

// Bound slow/stalled connections while leaving enough time for media requests.
// Closing a browser tab does not cancel the server-side FFmpeg/worker process.
httpServer.headersTimeout = 15_000;
httpServer.requestTimeout = 20 * 60 * 1000;
httpServer.keepAliveTimeout = 5_000;

let shutdownStarted=false;
async function gracefulShutdown(signal) {
  if(shutdownStarted)return; shutdownStarted=true;
  lifecycle.beginDrain(signal); runtimeLog.write('info','server_shutdown_begin',{signal});
  httpServer.close();
  try { await require('./services/reference-ai').close(); await require('./services/reference-analysis').close(); await require('./services/threads-projects').close(); } catch (_) {}
  const timeoutMs=Math.max(5000,Math.min(120000,Number(process.env.QTB_GRACEFUL_SHUTDOWN_MS||45000)||45000));
  const result=await lifecycle.waitForDrain({timeoutMs});
  runtimeLog.write(result.drained?'info':'warn','server_shutdown_drain',{signal,drained:result.drained,activeRequests:result.activeRequests,jobs:result.jobs});
  try { await require("./services/postgres-store").flushMirror(); await require("./services/postgres-store").close(); } catch (_) {}
  try { await require("./services/cache").close(); } catch (_) {}
  process.exit(result.drained?0:1);
}
process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.once('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('unhandledRejection', reason => runtimeLog.write('error','unhandled_rejection',{message:String(reason && reason.stack || reason).slice(0,2000)}));
process.on('uncaughtException', error => {
  runtimeLog.write('error','uncaught_exception',{message:String(error && error.stack || error).slice(0,2000)});
  console.error(error);
  setTimeout(() => process.exit(1), 50).unref();
});

httpServer.on("error", (error) => {
  if (error && error.code === "EADDRINUSE") {
    console.error(`\n[QTB.AI] Cổng ${PORT} đang được chương trình khác sử dụng.`);
    console.error("[QTB.AI] Trên Windows, hãy chạy lại npm start; launcher mới sẽ dừng server QTB.AI cũ trước khi khởi động.");
    process.exit(98);
    return;
  }
  throw error;
});
