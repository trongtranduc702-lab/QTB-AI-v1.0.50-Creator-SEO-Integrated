const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DB_FILE, ensureWritableDirs } = require("../storage");
const { applyMigrations, CURRENT_SCHEMA_VERSION } = require("../migrations");
const PACKAGE_VERSION = require("../../package.json").version;

function now() { return new Date().toISOString(); }
function safeNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function randPassword() {
  return "QTB-" + crypto.randomBytes(9).toString("base64url");
}
function clean(v) { return String(v || "").trim(); }
function envAdminCredentials() {
  const username = clean(process.env.ADMIN_USERNAME);
  const password = clean(process.env.ADMIN_PASSWORD);
  return username && password ? { username, password } : null;
}

function adminFromEnv() {
  const env = envAdminCredentials();
  if (!env) return null;
  return {
    username: env.username,
    password: env.password,
    mustChangePassword: false,
    source: "env",
    syncedAt: now()
  };
}

function defaultAdmin(existing) {
  const envAdmin = adminFromEnv();
  if (envAdmin) return envAdmin;

  const envUser = clean(process.env.ADMIN_USERNAME);

  const old = existing && typeof existing === "object" ? existing : {};
  const oldUser = clean(old.username) || envUser || "admin";
  const oldPass = clean(old.password);

  // v64/v67: tuyệt đối không để admin/admin123 tồn tại khi không có .env.
  if (oldPass && oldPass !== "admin123") {
    return {
      username: oldUser,
      password: oldPass,
      mustChangePassword: old.mustChangePassword !== false,
      generatedAt: old.generatedAt || now(),
      source: old.source || "local-random"
    };
  }

  return {
    username: oldUser === "admin" ? "qtb_admin" : oldUser,
    password: randPassword(),
    mustChangePassword: true,
    generatedAt: now(),
    source: "local-random"
  };
}

function baseDB(existingAdmin) {
  return {
    admin: defaultAdmin(existingAdmin),
    users: {},
    requests: [],
    requestsArchive: [],
    jobs: [],
    mediaJobs: [],
    jobHistoryHidden: {},
    downloads: [],
    vietsubs: [],
    withdrawals: [],
    affiliateLog: [],
    affiliatePayouts: [],
    sepayTxns: [],
    sepayUnmatched: [],
    usage: [],
    coinLedger: [],
    errorLog: [],
    adminAudit: [],
    supportNotes: [],
    accountTokens: [],
    securityEvents: [],
    notificationOutbox: [],
    releaseHistory: [],
    migrationAudit: [],
    workspaces: {},
    workspaceInvites: [],
    workspaceActivity: [],
    workspaceComments: [],
    workspaceLocks: [],
    workspaceTemplates: [],
    apiKeys: [],
    webhooks: [],
    webhookDeliveries: [],
    projectShares: [],
    workspaceProjectReviews: [],
    workspaceSocialMetrics: [],
    templateVersions: [],
    apiRequestLog: [],
    workspaceNotifications: [],
    workspaceNotificationPrefs: [],
    workspaceUsageEvents: [],
    workspaceBilling: [],
    workspaceInvoices: [],
    marketplaceTemplates: [],
    marketplaceReviews: [],
    organizations: [],
    organizationDomains: [],
    ssoConfigs: [],
    enterprisePolicies: [],
    auditExports: [],
    telemetryPrefs: [],
    telemetryEvents: [],
    crashReports: [],
    marketplacePublishers: [],
    marketplaceInstallations: [],
    collaborationPresence: [],
    collaborationRevisions: [],
    collaborationEvents: [],
    publicReleaseAudits: [],
    performanceSamples: [],
    brandKits: [],
    campaigns: [],
    campaignVariants: [],
    contentCalendar: [],
    autopilotRuns: [],
    meta: { schemaVersion: 0, createdBy: "QTB.AI", lastMigratedAt: null },
    settings: {
      referralSignupBonus: 1.5,
      minWithdraw: 80
    }
  };
}

function migrate(db) {
  let changed = false;
  if (!db || typeof db !== "object") { db = baseDB(); changed = true; }

  const base = baseDB(db.admin);
  for (const key of Object.keys(base)) {
    if (db[key] === undefined) { db[key] = base[key]; changed = true; }
  }

  // Admin env luôn thắng DB để deploy an toàn.
  const nextAdmin = defaultAdmin(db.admin);
  if (!db.admin || db.admin.username !== nextAdmin.username || db.admin.password !== nextAdmin.password || db.admin.mustChangePassword !== nextAdmin.mustChangePassword || db.admin.source !== nextAdmin.source) {
    db.admin = nextAdmin;
    changed = true;
  }

  if (!db.users || typeof db.users !== "object" || Array.isArray(db.users)) { db.users = {}; changed = true; }
  for (const key of ["requests", "requestsArchive", "jobs", "downloads", "vietsubs", "withdrawals", "affiliateLog", "affiliatePayouts", "sepayTxns", "sepayUnmatched", "usage", "coinLedger", "errorLog", "adminAudit", "supportNotes", "accountTokens", "securityEvents", "notificationOutbox", "releaseHistory", "migrationAudit", "workspaceInvites", "workspaceActivity", "workspaceComments", "workspaceLocks", "workspaceTemplates", "apiKeys", "webhooks", "webhookDeliveries", "projectShares", "workspaceProjectReviews", "workspaceSocialMetrics", "templateVersions", "apiRequestLog", "workspaceNotifications", "workspaceNotificationPrefs", "workspaceUsageEvents", "workspaceBilling", "workspaceInvoices", "marketplaceTemplates", "marketplaceReviews", "organizations", "organizationDomains", "ssoConfigs", "enterprisePolicies", "auditExports", "telemetryPrefs", "telemetryEvents", "crashReports", "marketplacePublishers", "marketplaceInstallations", "collaborationPresence", "collaborationRevisions", "collaborationEvents", "publicReleaseAudits", "performanceSamples", "brandKits", "campaigns", "campaignVariants", "contentCalendar", "autopilotRuns"]) {
    if (!Array.isArray(db[key])) { db[key] = []; changed = true; }
  }
  if (!db.workspaces || typeof db.workspaces !== 'object' || Array.isArray(db.workspaces)) { db.workspaces = {}; changed = true; }
  if (!db.jobHistoryHidden || typeof db.jobHistoryHidden !== 'object' || Array.isArray(db.jobHistoryHidden)) { db.jobHistoryHidden = {}; changed = true; }
  if (!Array.isArray(db.mediaJobs)) { db.mediaJobs = []; changed = true; }
  if (!db.settings || typeof db.settings !== "object") { db.settings = {}; changed = true; }
  if (typeof db.settings.referralSignupBonus !== "number") { db.settings.referralSignupBonus = 1.5; changed = true; }
  if (typeof db.settings.minWithdraw !== "number") { db.settings.minWithdraw = 80; changed = true; }

  for (const [uid, u] of Object.entries(db.users)) {
    if (!u || typeof u !== "object") { db.users[uid] = {}; changed = true; }
    const user = db.users[uid];
    if (typeof user.balance !== "number") { user.balance = safeNum(user.balance, 0); changed = true; }
    if (!user.createdAt) { user.createdAt = now(); changed = true; }
    if (!user.lastActive) { user.lastActive = user.createdAt; changed = true; }
    if (!user.loginType) { user.loginType = uid.startsWith("google_") ? "google" : "demo"; changed = true; }
    if (!user.referralCode) { user.referralCode = makeReferralCode(db, uid); changed = true; }
    if (!user.affiliate || typeof user.affiliate !== "object") { user.affiliate = { earnings: 0, withdrawable: 0, referredCount: 0 }; changed = true; }
    if (!Array.isArray(user.bankAccounts)) { user.bankAccounts = []; changed = true; }
    if (user.emailVerifiedAt === undefined) { user.emailVerifiedAt = user.loginType === "google" && user.email ? user.createdAt : null; changed = true; }
    if (!Array.isArray(user.knownDevices)) { user.knownDevices = []; changed = true; }
    if (!user.subscription || typeof user.subscription !== "object") {
      user.subscription = { planId: "free", planName: "Miễn phí", status: "inactive", startsAt: null, endsAt: null, lastRequestId: null };
      changed = true;
    }
  }

  const migrationResult = applyMigrations(db, { release: PACKAGE_VERSION });
  if (migrationResult.applied.length) changed = true;
  return { db: migrationResult.db, changed };
}

function readRaw() {
  ensureWritableDirs();
  try {
    if (!fs.existsSync(DB_FILE)) return null;
    const txt = fs.readFileSync(DB_FILE, "utf8");
    if (!txt.trim()) return null;
    return JSON.parse(txt);
  } catch (e) {
    const bad = DB_FILE + ".broken-" + Date.now();
    try { fs.renameSync(DB_FILE, bad); } catch (_) {}
    return null;
  }
}

function readDB() {
  const raw = readRaw();
  const { db, changed } = migrate(raw || baseDB());
  db.meta = db.meta || {}; db.meta.dataLayer = db.meta.dataLayer || {};
  db.meta.dataLayer.primary = String(process.env.DATA_BACKEND||"json").toLowerCase()==="postgres" ? "postgres" : "json";
  db.meta.dataLayer.postgresMirror = /^(1|true|yes)$/i.test(String(process.env.POSTGRES_MIRROR||""));
  db.meta.dataLayer.workerMode = /^(1|true|yes)$/i.test(String(process.env.QTB_EXTERNAL_WORKER||"")) ? "external" : "embedded";
  if (!raw || changed) writeDB(db);
  return db;
}

function writeDB(db) {
  ensureWritableDirs();
  const dir = path.dirname(DB_FILE);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = DB_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), {encoding:"utf8",mode:0o600});
  if (process.platform !== "win32") fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, DB_FILE);
  // v2.45: PostgreSQL primary compatibility mode uses PG as boot authority and write-through target; JSON remains a local runtime cache for legacy synchronous routes.
  try { require("../services/postgres-store").enqueueMirror(db); } catch (_) {}
}

function makeReferralCode(db, userId) {
  const seed = String(userId || "USER").replace(/^google_/, "").replace(/[^a-z0-9]/gi, "").slice(-5).toUpperCase() || "QTB";
  let code = "Q" + seed;
  let n = 0;
  while (findUserIdByReferralCode(db, code)) {
    n += 1;
    code = "Q" + seed + n;
  }
  return code;
}

function getUser(db, userId, profile = {}) {
  if (!db.users || typeof db.users !== "object") db.users = {};
  const id = String(userId || "guest");
  let user = db.users[id];
  if (!user) {
    user = db.users[id] = {
      name: profile.name || (id === "guest" ? "Khách" : id),
      email: profile.email || "",
      avatar: profile.avatar || "",
      balance: id === "guest" ? 0 : safeNum(process.env.STARTING_COINS, 0),
      loginType: id.startsWith("google_") ? "google" : (id === "guest" ? "guest" : "demo"),
      createdAt: now(),
      lastActive: now(),
      referralCode: "",
      referredBy: null,
      affiliate: { earnings: 0, withdrawable: 0, referredCount: 0 },
      bankAccounts: [],
      subscription: { planId: "free", planName: "Miễn phí", status: "inactive", startsAt: null, endsAt: null, lastRequestId: null },
      emailVerifiedAt: id.startsWith("google_") && profile.email ? now() : null,
      knownDevices: []
    };
    user.referralCode = makeReferralCode(db, id);
  } else {
    if (profile.name) user.name = profile.name;
    if (profile.email) user.email = profile.email;
    if (profile.avatar) user.avatar = profile.avatar;
    user.lastActive = now();
    if (typeof user.balance !== "number") user.balance = safeNum(user.balance, 0);
    if (!user.referralCode) user.referralCode = makeReferralCode(db, id);
    if (!user.affiliate) user.affiliate = { earnings: 0, withdrawable: 0, referredCount: 0 };
    if (!Array.isArray(user.bankAccounts)) user.bankAccounts = [];
    if (!user.subscription || typeof user.subscription !== "object") user.subscription = { planId: "free", planName: "Miễn phí", status: "inactive", startsAt: null, endsAt: null, lastRequestId: null };
  }
  return user;
}

function findUserIdByReferralCode(db, code) {
  const target = String(code || "").trim().toLowerCase();
  if (!target || !db || !db.users) return null;
  for (const [uid, user] of Object.entries(db.users)) {
    if (String(user.referralCode || "").trim().toLowerCase() === target) return uid;
  }
  return null;
}

module.exports = { readDB, writeDB, getUser, findUserIdByReferralCode, envAdminCredentials, adminFromEnv, DB_FILE };
