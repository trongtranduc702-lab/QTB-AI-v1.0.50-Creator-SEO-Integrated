const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const checks = [];
function check(label, ok, detail='') { checks.push({ label, ok, detail }); }
function text(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

const index = text('server/index.js');
const adminJs = text('public/js/admin.js');
const gitignore = text('.gitignore');
const topup = text('server/routes/topup.js');
const publicApi = text('server/routes/public-api.js');
const video60 = text('server/routes/video60.js');
const uploadSecurity = text('server/services/upload-security.js');
const security = text('server/services/security.js');
check('X-Powered-By bị tắt', index.includes('app.disable("x-powered-by")'));
check('Origin guard được bật', index.includes('security.originGuard'));
check('API rate limit được bật', index.includes('apiLimiter'));
check('Tác vụ nặng có rate limit riêng', index.includes('heavyLimiter'));
check('Ảnh biên lai không còn public static', !index.includes('express.static(storage.PROOFS_DIR)'));
check('Admin token không lưu localStorage', adminJs.includes('sessionStorage.getItem("qtb_admin_token")') && !adminJs.includes('localStorage.setItem("qtb_admin_token")'));
check('Upload biên lai kiểm tra magic bytes', topup.includes('validProofMagic'));
check('.env bị gitignore', /^\.env$/m.test(gitignore));
check('Session data bị gitignore', gitignore.includes('server/data/sessions.json'));
check('API upload có whitelist loại file', publicApi.includes('allowedFile(file,[\'image\',\'video\',\'audio\'])'));
check('API upload kiểm tra chữ ký file', publicApi.includes('validateUploadedFile'));
check('Creator asset bắt đăng nhập ở production', video60.includes('function requireCreatorUser') && video60.includes("if (process.env.NODE_ENV !== 'production') return true"));
check('Magic bytes dùng cho media upload', uploadSecurity.includes('matchesSignature') && uploadSecurity.includes('ftyp'));
check('Rate limiter có giới hạn bộ nhớ', security.includes('maxEntries = 10_000') && security.includes('Bound memory'));
check('Production giữ chặn iframe; local webview được phép ngoài production', security.includes("if (production) res.setHeader('X-Frame-Options', 'DENY')") && security.includes('const frameAncestors = production') && security.includes("frame-ancestors 'none'") && security.includes('https://*.vscode-webview.net') && security.includes('vscode-webview:'));

let failed = 0;
for (const c of checks) {
  if (!c.ok) failed++;
  console.log(`${c.ok ? '✅' : '❌'} ${c.label}${c.detail ? ' — ' + c.detail : ''}`);
}
if (failed) {
  console.error(`\n❌ Security check: ${failed} mục chưa đạt.`);
  process.exit(1);
}
console.log(`\n✅ Security check: ${checks.length}/${checks.length} mục đạt.`);
