const crypto = require('crypto');

function isProduction() {
  return process.env.NODE_ENV === 'production';
}

function requestId(req, res, next) {
  const incoming = String(req.headers['x-request-id'] || '').trim();
  const id = /^[A-Za-z0-9._:-]{8,100}$/.test(incoming)
    ? incoming
    : crypto.randomBytes(12).toString('hex');
  req.requestId = id;
  res.setHeader('X-Request-ID', id);
  next();
}

function securityHeaders(req, res, next) {
  const production = isProduction();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Local mobile-preview/editor webviews need to frame the dev server.
  // Keep legacy framing protection enabled for production responses only.
  if (production) res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Origin-Agent-Cluster', '?1');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  const frameAncestors = production
    ? "frame-ancestors 'none'"
    : "frame-ancestors 'self' http://localhost:* http://127.0.0.1:* http://[::1]:* https://*.vscode-webview.net vscode-webview: vscode-file: chrome-extension: moz-extension:";
  const contentSecurityPolicy = [
    "default-src 'self' https: data: blob:",
    "base-uri 'self'",
    "object-src 'none'",
    frameAncestors,
    "form-action 'self'",
    "img-src 'self' https: data: blob:",
    "media-src 'self' https: data: blob:",
    "font-src 'self' https: data:",
    "style-src 'self' 'unsafe-inline' https:",
    "script-src 'self' 'unsafe-inline' https:",
    "connect-src 'self' https:"
  ].join('; ');
  res.setHeader('Content-Security-Policy', contentSecurityPolicy);
  if (production && req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  if (req.path.startsWith('/api/') || req.path.startsWith('/auth/')) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
}


function methodGuard(req, res, next) {
  if (['TRACE', 'TRACK', 'CONNECT'].includes(String(req.method || '').toUpperCase())) {
    res.setHeader('Allow', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
    return res.status(405).json({ success: false, error: 'Phương thức HTTP không được phép.' });
  }
  next();
}

function fetchMetadataGuard(req, res, next) {
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(String(req.method || '').toUpperCase());
  const protectedPath = req.path.startsWith('/api/') || req.path.startsWith('/auth/');
  if (mutating && protectedPath && site === 'cross-site') {
    return res.status(403).json({ success: false, error: 'Yêu cầu cross-site đã bị chặn.' });
  }
  next();
}

function originGuard(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  const origin = String(req.headers.origin || '').trim();
  if (!origin) return next(); // server-to-server webhooks/CLI do not normally send Origin
  let parsed;
  try { parsed = new URL(origin); } catch (_) {
    return res.status(403).json({ success: false, error: 'Origin không hợp lệ.' });
  }
  // Use a configured canonical origin when available. Never trust raw forwarded headers.
  const configured = String(process.env.APP_BASE_URL || process.env.CALLBACK_URL || '').trim();
  let expected;
  try {
    expected = new URL(configured || `${req.protocol}://${req.headers.host || ''}`);
  } catch (_) {
    return res.status(403).json({ success: false, error: 'Origin máy chủ không hợp lệ.' });
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password ||
      parsed.pathname !== '/' || parsed.search || parsed.hash || parsed.origin !== expected.origin) {
    return res.status(403).json({ success: false, error: 'Yêu cầu cross-site đã bị chặn.' });
  }
  next();
}

function parseCookies(req) {
  const raw = String(req.headers.cookie || '');
  const out = {};
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key) out[key] = value;
  }
  return out;
}

function csrfCookie(req, res, next) {
  const cookies = parseCookies(req);
  let token = String(cookies['qtb.csrf'] || '');
  if (!/^[a-f0-9]{48}$/i.test(token)) {
    token = crypto.randomBytes(24).toString('hex');
    const secure = isProduction() && req.secure ? '; Secure' : '';
    res.append('Set-Cookie', `qtb.csrf=${token}; Path=/; SameSite=Strict; Max-Age=86400${secure}`);
  }
  req.csrfToken = token;
  next();
}

function csrfGuard(req, res, next) {
  const method = String(req.method || '').toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next();
  // Payment provider webhook is authenticated by its own route contract and cannot send browser CSRF tokens.
  if (req.path.replace(/\/$/, '').toLowerCase() === '/api/sepay/webhook') return next();
  const cookies = parseCookies(req);
  const cookieToken = String(cookies['qtb.csrf'] || '');
  const headerToken = String(req.headers['x-qtb-csrf'] || '');
  // Non-browser/server-to-server requests without cookies keep working; Origin/Fetch-Metadata guards cover browsers.
  if (!req.headers.cookie && !req.headers.origin && !req.headers['sec-fetch-site']) return next();
  const valid = /^[a-f0-9]{48}$/i.test(cookieToken) && /^[a-f0-9]{48}$/i.test(headerToken) && crypto.timingSafeEqual(Buffer.from(headerToken), Buffer.from(cookieToken));
  if (!valid) return res.status(403).json({ success: false, error: 'Phiên bảo mật đã hết hạn. Hãy tải lại trang và thử lại.' });
  next();
}

function clientKey(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown');
}

function createRateLimiter({ windowMs = 60_000, max = 120, maxEntries = 10_000, key = clientKey, message = 'Bạn thao tác quá nhanh. Hãy thử lại sau.' } = {}) {
  const hits = new Map();
  let lastSweep = 0;
  return function rateLimiter(req, res, next) {
    const now = Date.now();
    if (now - lastSweep > windowMs || hits.size >= maxEntries) {
      lastSweep = now;
      for (const [key, value] of hits) if (value.resetAt <= now) hits.delete(key);
      // Bound memory even when an attacker rotates source IPs faster than expiry.
      if (hits.size >= maxEntries) {
        const oldest = [...hits.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt).slice(0, Math.max(1, Math.floor(maxEntries * 0.1)));
        for (const [key] of oldest) hits.delete(key);
      }
    }
    const bucket = key(req);
    let item = hits.get(bucket);
    if (!item || item.resetAt <= now) item = { count: 0, resetAt: now + windowMs };
    item.count += 1;
    hits.set(bucket, item);
    const remaining = Math.max(0, max - item.count);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil(item.resetAt / 1000)));
    if (item.count > max) {
      const retry = Math.max(1, Math.ceil((item.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retry));
      return res.status(429).json({ success: false, error: message, retryAfterSeconds: retry });
    }
    next();
  };
}

function tokenMatches(supplied, current, previous='') {
  const candidate=String(supplied||'');
  for (const token of [current, previous].map(v=>String(v||'').trim()).filter(Boolean)) {
    const a=Buffer.from(candidate), b=Buffer.from(token);
    if (a.length===b.length && a.length>0 && crypto.timingSafeEqual(a,b)) return true;
  }
  return false;
}

function contentLengthGuard(maxBytes = 32 * 1024 * 1024) {
  const limit=Math.max(1024,Number(maxBytes)||32*1024*1024);
  return function(req,res,next){
    const n=Number(req.headers['content-length']||0);
    if(Number.isFinite(n)&&n>limit) return res.status(413).json({success:false,error:'Request body quá lớn.'});
    next();
  };
}

function safeBodyLimit(value, fallback = '20mb') {
  const s = String(value || '').trim().toLowerCase();
  return /^\d+(kb|mb)$/.test(s) ? s : fallback;
}

module.exports = { requestId, securityHeaders, methodGuard, fetchMetadataGuard, originGuard, csrfCookie, csrfGuard, createRateLimiter, safeBodyLimit, tokenMatches, contentLengthGuard };
