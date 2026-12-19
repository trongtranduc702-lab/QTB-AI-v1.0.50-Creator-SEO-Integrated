/**
 * deploy-status.js — kiểm tra nhanh cấu hình production/deploy cho QTB.AI.
 * Không trả secret/key thật; chỉ báo đã cấu hình hay chưa.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const storage = require('../storage');
const adminGoogle = require('./admin-google-access');

function clean(v) { return String(v || '').trim(); }
function boolEnv(name) { return !!clean(process.env[name]); }
function isPlaceholder(value) {
  const s = clean(value).toLowerCase();
  if (!s) return false;
  return s === '...' || /(^|_)(your|example|placeholder|changeme|change_me)(_|$)/.test(s) || /dan_|dán_|doi_|đổi_|vao_day|vào_đây|mat_khau|chuoi_random|chuoi_ngau_nhien/.test(s);
}
function mask(v) {
  const s = clean(v);
  if (!s) return '';
  if (s.length <= 8) return '********';
  return s.slice(0, 3) + '…' + s.slice(-3);
}
function access(dir, mode) {
  try { fs.accessSync(dir, mode); return true; } catch (_) { return false; }
}
function statSize(file) {
  try { return fs.statSync(file).size; } catch (_) { return 0; }
}
function envCheck(name, label, requiredInProduction = false, note = '') {
  const value = clean(process.env[name]);
  const prod = process.env.NODE_ENV === 'production';
  const required = !!(requiredInProduction && prod);
  if (value && !isPlaceholder(value)) return { key: name, label, status: 'ok', present: true, masked: mask(value), message: 'Đã cấu hình' + (note ? ` — ${note}` : '') };
  if (value && isPlaceholder(value)) {
    return { key: name, label, status: required ? 'error' : 'warn', present: false, masked: '', message: 'Đang để giá trị mẫu/placeholder, cần thay bằng giá trị thật.' };
  }
  return { key: name, label, status: required ? 'error' : 'warn', present: false, masked: '', message: required ? 'Thiếu khi chạy production' : 'Chưa cấu hình' };
}

function getPackageVersion() {
  try { return require('../../package.json').version || 'unknown'; } catch (_) { return 'unknown'; }
}

function providerEnvChecks() {
  // AI stack: chỉ OpenAI. Downloader/SePay là tích hợp hạ tầng riêng, không phải AI provider.
  return [
    envCheck('OPENAI_API_KEY', 'OpenAI AI/TTS/Vietsub/Video60', false),
    envCheck('FALLBACK_DOWNLOADER_API_URL', 'Fallback downloader API', false),
    envCheck('SEPAY_API_KEY', 'SePay webhook', false)
  ];
}


function buildDeployStatus() {
  storage.ensureWritableDirs();
  const prod = process.env.NODE_ENV === 'production';
  const sessionSecret = clean(process.env.SESSION_SECRET);
  const adminPassword = clean(process.env.ADMIN_PASSWORD);
  const callbackUrl = clean(process.env.CALLBACK_URL);
  const hasGoogle = boolEnv('GOOGLE_CLIENT_ID') && boolEnv('GOOGLE_CLIENT_SECRET');

  const checks = [];
  const adminEmails = adminGoogle.configuredEmails();
  checks.push({ key:'ADMIN_GOOGLE_EMAILS', label:'Gmail quản trị', status:adminEmails.length>=1?'ok':(prod?'error':'warn'), present:adminEmails.length>=1, message:adminEmails.length>=1?'Đã cấu hình Gmail quản trị.':`Cần ít nhất 1 Gmail quản trị hợp lệ.` });
  const adminGooglePasswordConfigured = adminGoogle.passwordConfigured();
  checks.push({ key:'ADMIN_GOOGLE_PASSWORD', label:'Mật khẩu xác thực admin', status:adminGooglePasswordConfigured?'ok':(prod?'error':'warn'), present:adminGooglePasswordConfigured, message:adminGooglePasswordConfigured?'Đã cấu hình mật khẩu bổ sung cho Gmail admin.':'Cần đặt ADMIN_GOOGLE_PASSWORD tối thiểu 12 ký tự trong môi trường server.' });
  if (adminGoogle.passwordLoginEnabled()) {
    checks.push(envCheck('ADMIN_USERNAME', 'Admin username dự phòng', prod));
    checks.push(envCheck('ADMIN_PASSWORD', 'Admin password dự phòng', prod));
    if (adminPassword && adminPassword.length < 10) {
      checks.push({ key: 'ADMIN_PASSWORD_LENGTH', label: 'Độ mạnh mật khẩu admin', status: prod ? 'error' : 'warn', message: 'Nên đặt ADMIN_PASSWORD tối thiểu 10 ký tự.' });
    } else if (adminPassword) {
      checks.push({ key: 'ADMIN_PASSWORD_LENGTH', label: 'Độ mạnh mật khẩu admin', status: 'ok', message: 'Mật khẩu đủ dài.' });
    }
  } else {
    checks.push({ key:'ADMIN_PASSWORD_LOGIN_ENABLED', label:'Đăng nhập admin bằng mật khẩu', status:'ok', present:false, message:'Đã tắt; production chỉ cho Gmail có trong danh sách quản trị.' });
  }
  checks.push(envCheck('SESSION_SECRET', 'Session secret', prod));
  if (sessionSecret && sessionSecret.length < 24) {
    checks.push({ key: 'SESSION_SECRET_LENGTH', label: 'Độ mạnh session secret', status: prod ? 'error' : 'warn', message: 'SESSION_SECRET nên dài tối thiểu 24 ký tự để tránh bị đoán.' });
  } else if (sessionSecret) {
    checks.push({ key: 'SESSION_SECRET_LENGTH', label: 'Độ mạnh session secret', status: 'ok', message: 'SESSION_SECRET đủ dài.' });
  }
  checks.push(envCheck('GOOGLE_CLIENT_ID', 'Google OAuth Client ID', prod));
  checks.push(envCheck('GOOGLE_CLIENT_SECRET', 'Google OAuth Client Secret', prod));
  checks.push(envCheck('CALLBACK_URL', 'Google Callback URL', prod));
  if (prod && callbackUrl && !/^https:\/\//i.test(callbackUrl)) {
    checks.push({ key: 'CALLBACK_URL_HTTPS', label: 'Callback HTTPS', status: 'error', message: 'Production nên dùng CALLBACK_URL bắt đầu bằng https://.' });
  } else if (callbackUrl) {
    checks.push({ key: 'CALLBACK_URL_HTTPS', label: 'Callback HTTPS', status: /^https:\/\//i.test(callbackUrl) ? 'ok' : 'warn', message: /^https:\/\//i.test(callbackUrl) ? 'Callback dùng HTTPS.' : 'Local HTTP OK; production phải đổi sang HTTPS.' });
  }

  const dataDirWritable = access(storage.DATA_ROOT, fs.constants.W_OK);
  const dbDirWritable = access(path.dirname(storage.DB_FILE), fs.constants.W_OK);
  checks.push({
    key: 'DATA_DIR',
    label: 'Database/storage bền',
    status: storage.USING_PERSISTENT_DATA_DIR ? 'ok' : (prod ? 'error' : 'warn'),
    message: storage.USING_PERSISTENT_DATA_DIR
      ? `Đang dùng DATA_DIR/volume: ${storage.DATA_ROOT}`
      : 'Chưa đặt DATA_DIR. Local vẫn chạy, nhưng deploy thật có thể mất coin/lịch sử khi redeploy.'
  });
  checks.push({ key: 'DATA_ROOT_WRITABLE', label: 'Quyền ghi DATA_ROOT', status: dataDirWritable ? 'ok' : 'error', message: dataDirWritable ? 'Có thể ghi dữ liệu.' : `Không ghi được vào ${storage.DATA_ROOT}` });
  checks.push({ key: 'DB_DIR_WRITABLE', label: 'Quyền ghi database', status: dbDirWritable ? 'ok' : 'error', message: dbDirWritable ? 'Có thể ghi db.json.' : `Không ghi được vào ${path.dirname(storage.DB_FILE)}` });

  const nodeMajor = Number(process.versions.node.split('.')[0]);
  checks.push({ key: 'NODE_VERSION', label: 'Node.js version', status: nodeMajor >= 18 ? 'ok' : 'error', message: `Node ${process.versions.node}${nodeMajor >= 18 ? ' OK' : ' — cần >=18'}` });

  const pgConfigured = !!clean(process.env.DATABASE_URL);
  const pgMirror = /^(1|true|yes)$/i.test(clean(process.env.POSTGRES_MIRROR));
  const dataBackend = clean(process.env.DATA_BACKEND).toLowerCase() || "json"; const pgPrimary = dataBackend === "postgres";
  checks.push({ key: 'POSTGRES_DATA_LAYER', label: 'PostgreSQL data layer', status: pgPrimary ? (pgConfigured?'ok':'error') : (pgConfigured?'ok':'warn'), message: pgPrimary ? (pgConfigured?'PostgreSQL primary compatibility mode đã bật.':'DATA_BACKEND=postgres nhưng thiếu DATABASE_URL.') : (pgConfigured ? `DATABASE_URL đã cấu hình${pgMirror ? ' + shadow mirror bật' : ''}.` : 'Chưa cấu hình DATABASE_URL; QTB.AI đang dùng JSON local/persistent như trước.') });
  const cacheBackend = require('./cache').backend(); checks.push({key:'CACHE_LAYER',label:'Cache layer',status:cacheBackend==='memory'?'warn':'ok',message:cacheBackend==='memory'?'Memory cache local; production nhiều instance nên dùng Upstash/Redis.':`Cache backend: ${cacheBackend}.`});
  const objectStorage = require('./object-storage').status();
  checks.push({ key: 'OBJECT_STORAGE', label: 'Object storage', status: objectStorage.ready ? (objectStorage.driver === 'local' ? 'warn' : 'ok') : 'warn', message: objectStorage.driver === 'local' ? 'Đang dùng local output storage; phù hợp local/1 máy.' : (objectStorage.ready ? `Driver ${objectStorage.driver} đã có cấu hình cơ bản.` : `Thiếu: ${objectStorage.missing.join(', ')}`) });

  const optionalProviders = providerEnvChecks();
  const openaiConfigured = optionalProviders.some(x => x.key === 'OPENAI_API_KEY' && x.present);
  if (!openaiConfigured) checks.push({ key: 'AI_DEMO_MODE', label: 'OpenAI', status: 'warn', message: 'Chưa có OPENAI_API_KEY. Các tính năng AI/TTS/Vietsub/Video60 cần AI sẽ chưa chạy thật.' });
  else checks.push({ key: 'AI_DEMO_MODE', label: 'OpenAI', status: 'ok', message: 'OPENAI_API_KEY đã cấu hình; AI stack dùng OpenAI.' });

  const errors = checks.filter(x => x.status === 'error').length;
  const warnings = checks.filter(x => x.status === 'warn').length;
  return {
    success: true,
    app: 'QTB.AI',
    version: 'production',
    packageVersion: getPackageVersion(),
    build: require('./build-info').buildInfo(),
    production: prod,
    productionReady: errors === 0 && (!prod || storage.USING_PERSISTENT_DATA_DIR),
    summary: { errors, warnings, ok: checks.filter(x => x.status === 'ok').length },
    runtime: {
      node: process.versions.node,
      platform: `${os.platform()} ${os.arch()}`,
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime())
    },
    dataLayer: {
      primary: pgPrimary ? 'postgres' : 'json',
      postgresConfigured: pgConfigured,
      postgresMirror: pgMirror,
      cacheBackend: cacheBackend,
      externalWorker: !/^(0|false|off)$/i.test(String(process.env.BACKGROUND_WORKER_ENABLED||'1')),
      objectStorage: objectStorage
    },
    storage: {
      mode: storage.USING_PERSISTENT_DATA_DIR ? 'persistent DATA_DIR/volume' : 'local project folder',
      dataRoot: storage.DATA_ROOT,
      dbFile: storage.DB_FILE,
      dbExists: fs.existsSync(storage.DB_FILE),
      dbSizeBytes: statSize(storage.DB_FILE),
      outputsDir: storage.OUTPUTS_DIR,
      downloadsDir: storage.DOWNLOADS_DIR,
      previewsDir: storage.PREVIEWS_DIR,
      proofsDir: storage.PROOFS_DIR,
      sessionFile: path.join(storage.DATA_ROOT, 'sessions.json')
    },
    oauth: {
      googleConfigured: hasGoogle,
      callbackUrl: callbackUrl || ''
    },
    optionalProviders,
    checks
  };
}

module.exports = { buildDeployStatus };
