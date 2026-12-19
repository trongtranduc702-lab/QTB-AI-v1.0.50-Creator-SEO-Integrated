/**
 * Google OAuth routes (bản viết lại — dễ debug hơn)
 *
 *   GET  /auth/google           → chuyển sang Google (hoặc hiện hướng dẫn nếu chưa cấu hình)
 *   GET  /auth/google/callback  → Google gọi về; nếu lỗi sẽ kèm LÝ DO rõ ràng
 *   GET  /auth/status           → JSON cho biết đã cấu hình đúng chưa (để kiểm tra nhanh)
 *   GET  /auth/me               → người dùng đang đăng nhập (JSON)
 *   POST /auth/logout           → đăng xuất
 */
const express = require("express");
const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const { readDB, writeDB, getUser } = require("../data/db");
const accountSecurity = require("../services/account-security");
const adminGoogle = require("../services/admin-google-access");

const router = express.Router();

// ── Đọc cấu hình (trim để tránh lỗi do dư khoảng trắng khi copy/paste) ────────
function cfg() {
  const id     = (process.env.GOOGLE_CLIENT_ID     || "").trim();
  const secret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const cb     = (process.env.CALLBACK_URL || "http://localhost:3000/auth/google/callback").trim();
  const placeholder = !id || !secret ||
    id.startsWith("YOUR_") || secret.startsWith("YOUR_") ||
    id.includes("dán_") || secret.includes("dán_");
  return { id, secret, cb, configured: !placeholder };
}

// ── Đăng ký Google strategy (chỉ khi đã cấu hình) ─────────────────────────────
const C = cfg();
if (C.configured) {
  passport.use(new GoogleStrategy({
    clientID:     C.id,
    clientSecret: C.secret,
    callbackURL:  C.cb,
    state: true, // Bind Google callbacks to the browser session; reject login CSRF.
    scope: ["profile", "email"]
  }, (accessToken, refreshToken, googleProfile, done) => {
    try {
      const db = readDB();
      const userId = "google_" + googleProfile.id;
      const profile = {
        name:   googleProfile.displayName || "Người dùng",
        email:  (googleProfile.emails && googleProfile.emails[0] && googleProfile.emails[0].value) || "",
        avatar: (googleProfile.photos && googleProfile.photos[0] && googleProfile.photos[0].value) || ""
      };
      const storedUser = getUser(db, userId, profile);
      if (profile.email && !storedUser.emailVerifiedAt) storedUser.emailVerifiedAt = new Date().toISOString();
      writeDB(db);
      done(null, { userId, ...profile });
    } catch (e) {
      done(e);
    }
  }));
}

passport.serializeUser((user, done)  => done(null, user));
passport.deserializeUser((user, done) => done(null, user));

// ── Trang hướng dẫn khi CHƯA cấu hình (thay cho lỗi invalid_client khó hiểu) ──
function notConfiguredPage(res) {
  const c = cfg();
  res.status(200).send(`<!doctype html><html lang="vi"><meta charset="utf-8">
  <title>Chưa cấu hình Google đăng nhập</title>
  <body style="font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 20px;line-height:1.6;color:#1e293b">
  <h2>⚠️ Chưa cấu hình đăng nhập Google</h2>
  <p>Server chưa có <code>GOOGLE_CLIENT_ID</code> / <code>GOOGLE_CLIENT_SECRET</code> hợp lệ trong file <code>.env</code>.</p>
  <ol>
    <li>Tạo OAuth Client (loại <b>Web application</b>) tại Google Cloud Console.</li>
    <li>Thêm <b>Authorized redirect URI</b> đúng y hệt:<br>
        <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px">${c.cb}</code></li>
    <li>Điền <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code> vào <code>.env</code> rồi chạy lại server.</li>
  </ol>
  <p><a href="/">← Quay lại trang chính</a></p>
  </body></html>`);
}

// ── Bắt đầu đăng nhập ─────────────────────────────────────────────────────────
router.get("/google", (req, res, next) => {
  if (!cfg().configured) return notConfiguredPage(res);
  passport.authenticate("google", {
    scope: ["profile", "email"],
    prompt: "select_account"           // luôn cho chọn tài khoản → tránh kẹt phiên cũ
  })(req, res, next);
});

// ── Google gọi về — dùng custom callback để LẤY ĐƯỢC lý do lỗi ────────────────
router.get("/google/callback", (req, res, next) => {
  if (!cfg().configured) return notConfiguredPage(res);

  // Google trả lỗi ngay trên URL (vd: access_denied, redirect_uri_mismatch)
  if (req.query.error) {
    return res.redirect("/?login=fail&reason=" + encodeURIComponent(req.query.error));
  }

  passport.authenticate("google", (err, user, info) => {
    if (err) {
      const msg = (err && (err.message || err.code)) || "oauth_error";
      console.error("[auth] Google callback error:", msg);
      const publicReason = process.env.NODE_ENV === "production" ? "oauth_error" : msg;
      return res.redirect("/?login=fail&reason=" + encodeURIComponent(publicReason));
    }
    if (!user) {
      const msg = (info && info.message) || "no_user";
      return res.redirect("/?login=fail&reason=" + encodeURIComponent(msg));
    }
    req.session.regenerate((regenErr) => {
      if (regenErr) return res.redirect("/?login=fail&reason=session_error");
      req.login(user, (e) => {
        if (e) return res.redirect("/?login=fail&reason=session_error");
        try { const db=readDB(); const stored=getUser(db,user.userId,user); accountSecurity.recordLoginSecurity(db,user.userId,stored,req); writeDB(db); } catch (_) {}
        return res.redirect(adminGoogle.isAllowedUser(user) ? "/admin-login.html?step=password" : "/?login=success");
      });
    });
  })(req, res, next);
});

// ── Kiểm tra cấu hình nhanh: mở http://localhost:3000/auth/status ─────────────
router.get("/status", (req, res) => {
  const c = cfg();
  if (process.env.NODE_ENV === "production") {
    return res.json({ configured: c.configured });
  }
  res.json({
    configured: c.configured,
    callbackUrl: c.cb,
    clientIdPreview: c.id ? c.id.slice(0, 12) + "..." : null,
    hint: c.configured
      ? "Đã cấu hình. Đảm bảo redirect URI trên Google Console trùng với callbackUrl ở trên."
      : "Chưa có GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET hợp lệ trong .env."
  });
});

// ── Người dùng hiện tại ───────────────────────────────────────────────────────
router.get("/me", (req, res) => {
  res.set("Cache-Control", "no-store");
  if (req.isAuthenticated && req.isAuthenticated()) {
    return res.json({ loggedIn: true, user: req.user, adminAccess: adminGoogle.isAllowedRequest(req), adminPasswordVerified: adminGoogle.isPasswordVerified(req) });
  }
  res.json({ loggedIn: false, user: null, adminAccess: false, previewOnly: process.env.NODE_ENV === 'production' });
});

function sessionDevice(ua = "") {
  const s = String(ua);
  const device = /iPhone|iPad|iPod/i.test(s) ? "iPhone / iPad" : /Android/i.test(s) ? "Android" : /Windows/i.test(s) ? "Windows" : /Macintosh|Mac OS X/i.test(s) ? "Mac" : "Thiết bị khác";
  const browser = /Edg\//.test(s) ? "Edge" : /OPR\//.test(s) ? "Opera" : /Chrome\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : /Firefox\//.test(s) ? "Firefox" : "Trình duyệt";
  return { device, browser };
}
function authUserId(sess) {
  return sess && sess.passport && sess.passport.user && sess.passport.user.userId;
}
router.get("/sessions", (req, res) => {
  if (!(req.isAuthenticated && req.isAuthenticated())) return res.status(401).json({ loggedIn: false, sessions: [] });
  const store = req.sessionStore;
  if (!store || typeof store.all !== "function") {
    const d = sessionDevice(req.headers["user-agent"] || "");
    return res.json({ loggedIn: true, sessions: [{ current: true, ...d, lastActiveLabel: "Phiên hiện tại" }] });
  }
  store.all((err, items) => {
    if (err) return res.status(500).json({ loggedIn: true, sessions: [], error: "Không đọc được phiên đăng nhập." });
    const uid = req.user.userId;
    const now = Date.now();
    const sessions = (items || []).filter(x => authUserId(x.session) === uid).map(x => {
      const meta = (x.session && x.session.qtbDevice) || {};
      const d = sessionDevice(meta.ua || "");
      const last = Number(meta.lastActiveAt || meta.createdAt || 0);
      const mins = last ? Math.max(0, Math.floor((now-last)/60000)) : null;
      return { current: x.sid === req.sessionID, ...d, lastActiveLabel: mins === null ? "Đang hoạt động" : mins < 1 ? "Vừa hoạt động" : mins < 60 ? `${mins} phút trước` : `${Math.floor(mins/60)} giờ trước` };
    }).sort((a,b)=>Number(b.current)-Number(a.current));
    res.json({ loggedIn: true, sessions });
  });
});
router.post("/sessions/logout-others", (req, res) => {
  if (!(req.isAuthenticated && req.isAuthenticated())) return res.status(401).json({ success: false, error: "Bạn chưa đăng nhập." });
  const store = req.sessionStore;
  if (!store || typeof store.all !== "function") return res.json({ success: true, removed: 0 });
  store.all((err, items) => {
    if (err) return res.status(500).json({ success: false, error: "Không đọc được phiên đăng nhập." });
    const targets=(items||[]).filter(x=>x.sid!==req.sessionID && authUserId(x.session)===req.user.userId);
    if(!targets.length)return res.json({success:true,removed:0});
    let left=targets.length, removed=0, failed=false;
    targets.forEach(x=>store.destroy(x.sid,e=>{if(e)failed=true;else removed++;if(--left===0)res.status(failed?500:200).json({success:!failed,removed,error:failed?"Một số phiên không thể đăng xuất.":undefined});}));
  });
});

router.post("/logout", (req, res) => {
  req.logout(() => {
    if (!req.session) return res.json({ success: true });
    req.session.destroy(() => res.json({ success: true }));
  });
});

module.exports = router;
