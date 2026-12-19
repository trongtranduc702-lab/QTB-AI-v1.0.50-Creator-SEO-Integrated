#!/usr/bin/env node
/** QTB.AI — tự khởi động server và test nhanh các trang/API quan trọng. */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");

const root = path.join(__dirname, "..");
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "qtb-smoke-"));
const port = 35000 + Math.floor(Math.random() * 10000);
const base = `http://127.0.0.1:${port}`;
const logs = [];
const env = {
  ...process.env,
  PORT: String(port),
  NODE_ENV: "development",
  DATA_DIR: dataDir,
  SESSION_SECRET: "smoke-test-session-secret-abcdefghijklmnopqrstuvwxyz",
  ADMIN_USERNAME: "smoke-admin",
  ADMIN_PASSWORD: "SmokePassword!2026",
  ADMIN_PASSWORD_LOGIN_ENABLED: "1",
  APP_BASE_URL: base,
  CALLBACK_URL: `${base}/auth/google/callback`,
  SEPAY_API_KEY: ""
};
const child = spawn(process.execPath, ["server/index.js"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
child.stdout.on("data", chunk => logs.push(chunk.toString()));
child.stderr.on("data", chunk => logs.push(chunk.toString()));

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
async function json(url, options) {
  const response = await fetch(base + url, options);
  let body = null;
  try { body = await response.json(); } catch (_) { /* body can be HTML */ }
  return { response, body };
}
async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    if (child.exitCode !== null) throw new Error("Server thoát sớm.\n" + logs.join(""));
    try {
      const res = await fetch(base + "/api/health");
      if (res.ok) return;
    } catch (_) { /* retry */ }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error("Server không khởi động kịp.\n" + logs.join(""));
}

(async () => {
  try {
    const FileSessionStore = require("../server/services/file-session-store");
    const sessionFile = path.join(dataDir, "session-store-test.json");
    const store = new FileSessionStore({ file: sessionFile, defaultTtlMs: 60_000 });
    await new Promise((resolve, reject) => store.set("sid-test", { cookie: { maxAge: 60_000 }, user: { id: "u1" } }, err => err ? reject(err) : resolve()));
    const storedSession = await new Promise((resolve, reject) => store.get("sid-test", (err, value) => err ? reject(err) : resolve(value)));
    assert(storedSession && storedSession.user && storedSession.user.id === "u1", "File session store không đọc lại được phiên");
    await new Promise((resolve, reject) => store.destroy("sid-test", err => err ? reject(err) : resolve()));

    await waitForServer();

    const health = await json("/api/health");
    assert(health.response.status === 200, "Health endpoint không trả 200");
    assert(health.body && health.body.release === "production", "Health chưa báo release production");

    const pages = ["/", "/download.html", "/vietsub.html", "/background.html", "/history.html", "/settings.html", "/tts.html", "/music.html", "/video60.html", "/coin-topup.html", "/admin.html", "/privacy.html", "/terms.html"];
    for (const page of pages) {
      const res = await fetch(base + page);
      assert(res.status === 200, `${page} trả HTTP ${res.status}`);
      if (page === "/") assert(res.headers.get("x-content-type-options") === "nosniff", "Thiếu security headers");
    }

    const catalog = await json("/api/topup-requests/packages");
    assert(catalog.response.status === 200 && catalog.body.success, "Không tải được bảng giá nạp coin");
    assert(catalog.body.packages.length === 8, "Bảng giá chuẩn phải có 8 gói (5 Coin + 3 gói tháng)");
    assert(catalog.body.packages.filter(p => (p.kind || "coin") === "coin").length === 5, "Phải có 5 gói nạp Coin");
    assert(catalog.body.packages.filter(p => p.kind === "subscription").length === 3, "Phải có 3 gói tháng");

    const tampered = await json("/api/topup-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "smoke_user", packageId: "p500", coins: 999999, amount: 1, transactionRef: "NAPCOIN80" })
    });
    assert(tampered.response.status === 201 && tampered.body.success, "Không tạo được yêu cầu nạp test");
    assert(tampered.body.request.coins === 80, "Backend vẫn tin số coin bị sửa từ frontend");
    assert(tampered.body.request.amount === 50000, "Backend vẫn tin số tiền bị sửa từ frontend");
    assert(tampered.body.request.pricingSource === "server-authoritative", "Yêu cầu chưa đánh dấu giá do server quyết định");


    const monthly = await json("/api/topup-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "smoke_monthly", packageId: "m_creator", coins: 1, amount: 1, transactionRef: "GOITHANGCREATOR" })
    });
    assert(monthly.response.status === 201 && monthly.body.success, "Không tạo được yêu cầu gói tháng test");
    assert(monthly.body.request.kind === "subscription", "Yêu cầu gói tháng chưa có kind=subscription");
    assert(monthly.body.request.amount === 199000 && monthly.body.request.coins === 2000, "Backend chưa áp giá/quà gói tháng từ server");
    assert(monthly.body.request.durationDays === 30 && monthly.body.request.planName === "Creator", "Thông tin gói tháng sai");

    const duplicate = await json("/api/topup-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "smoke_user", packageId: "p500", transactionRef: "NAPCOIN80" })
    });
    assert(duplicate.response.status === 409, "Chưa chặn double-click yêu cầu nạp coin");

    const invalid = await json("/api/topup-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "smoke_user_2", packageId: "p-hacked", transactionRef: "NAPCOIN999999" })
    });
    assert(invalid.response.status === 400, "Gói nạp giả chưa bị từ chối");

    const sepay = await json("/api/sepay/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "fake", transferType: "in", transferAmount: 50000, content: "NAPCOIN80" })
    });
    assert(sepay.response.status === 503, "Webhook SePay chưa khóa khi thiếu API key");

    const unauthorized = await json("/api/admin/stats");
    assert(unauthorized.response.status === 401, "Admin API chưa chặn truy cập trái phép");

    const login = await json("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD })
    });
    assert(login.response.status === 200 && login.body.token, "Admin login test thất bại");
    const stats = await json("/api/admin/stats", { headers: { Authorization: `Bearer ${login.body.token}` } });
    assert(stats.response.status === 200, "Admin token không dùng được");

    const monthlyApprove = await json(`/api/admin/requests/${monthly.body.request.id}/approve`, { method: "POST", headers: { Authorization: `Bearer ${login.body.token}` } });
    assert(monthlyApprove.response.status === 200 && monthlyApprove.body.success, "Admin không duyệt được gói tháng");
    assert(monthlyApprove.body.request.subscriptionEndsAt, "Duyệt gói tháng chưa tạo ngày hết hạn");
    const monthlyProfile = await json("/api/users/smoke_monthly/profile");
    assert(monthlyProfile.response.status === 200 && monthlyProfile.body.subscription && monthlyProfile.body.subscription.status === "active", "Profile chưa nhận gói tháng active");
    assert(monthlyProfile.body.subscription.planId === "creator", "Profile nhận sai gói tháng");

    const video60Status = await json("/api/video60/status");
    assert(video60Status.response.status === 200 && video60Status.body.success, "Video60 status lỗi");
    assert(video60Status.body.provider === "OpenAI", "Video60 chưa chuyển sang OpenAI");
    assert(video60Status.body.components && video60Status.body.components.openaiReady === false, "Smoke test không có OPENAI_API_KEY nhưng Video60 lại báo OpenAI ready");
    assert(Array.isArray(video60Status.body.supportedDurations) && video60Status.body.supportedDurations.includes(60), "Video60 thiếu duration 60s");
    const mediaShowcaseContract = await json("/api/video60/template-contract?templateId=news%2Fmedia-showcase");
    assert(mediaShowcaseContract.response.status === 200 && mediaShowcaseContract.body.success, "Không tải được hợp đồng chỉnh sửa Media Showcase");
    assert(mediaShowcaseContract.body.contract.width === 1080 && mediaShowcaseContract.body.contract.height === 1920, "Media Showcase chưa khóa đầu ra 1080x1920");
    assert(mediaShowcaseContract.body.contract.layoutMode === "persistent", "Media Showcase chưa khóa layout xuyên suốt video");
    assert(mediaShowcaseContract.body.templateData && mediaShowcaseContract.body.templateData.publisher, "Media Showcase thiếu dữ liệu chỉnh sửa mặc định");
    const techDarkContract = await json("/api/video60/template-contract?templateId=news%2Ftech-dark");
    assert(techDarkContract.response.status === 200 && techDarkContract.body.success, "Chưa bật hợp đồng chỉnh sửa cho toàn bộ template");
    assert(techDarkContract.body.contract.layoutMode === "scene", "Tech Dark chưa dùng layout cảnh đã khóa");
    assert(techDarkContract.body.templateData && techDarkContract.body.templateData.headline && techDarkContract.body.templateData.body, "Tech Dark thiếu nội dung chỉnh sửa mặc định");
    const quickTemplateNoFile = await json("/api/video60/render-template-test", { method: "POST" });
    assert(quickTemplateNoFile.response.status === 400 && quickTemplateNoFile.body && quickTemplateNoFile.body.success === false, "Tạo test template phải yêu cầu ảnh hoặc video nguồn");
    const video60PlanNoFile = await json("/api/video60/plan", { method: "POST" });
    assert(video60PlanNoFile.response.status === 400 && video60PlanNoFile.body && video60PlanNoFile.body.success === false, "Video60 plan phải từ chối khi chưa có video nguồn");

    const authMe = await json("/auth/me");
    assert(authMe.response.status === 200 && authMe.body.loggedIn === false, "Auth guest state sai");

    console.log(`✅ Smoke test OK: ${pages.length} trang, Video60 OpenAI-first, Coin + gói tháng, SePay và admin auth.`);
  } finally {
    child.kill("SIGTERM");
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 1500);
      child.once("exit", () => { clearTimeout(timer); resolve(); });
    });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
})().catch(err => {
  console.error("❌ Smoke test thất bại:", err.message);
  if (logs.length) console.error(logs.join(""));
  process.exitCode = 1;
});
