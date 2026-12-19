#!/usr/bin/env node
/**
 * QTB.AI — kiểm tra cấu hình .env / Environment Variables trước khi deploy.
 * Chạy local: npm run check:env
 * Trên hosting: mở Shell/Console rồi chạy lệnh này sau khi set biến môi trường.
 */
const fs = require('fs');
const path = require('path');

function loadEnvFile() {
  const candidates = [process.env.ENV_FILE, path.join(process.cwd(), '.env'), path.join(__dirname, '..', '.env')].filter(Boolean);
  for (const envPath of [...new Set(candidates)]) {
    if (!fs.existsSync(envPath)) continue;
    const raw = fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '');
    raw.split(/\r?\n/).forEach(line => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const m = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!m) return;
      let value = m[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
      if (process.env[m[1]] === undefined) process.env[m[1]] = value;
    });
    return envPath;
  }
  return null;
}

const loaded = loadEnvFile();
const storage = require('../server/storage');
const { buildDeployStatus } = require('../server/services/deploy-status');
const status = buildDeployStatus();

console.log('QTB.AI deploy config check');
console.log('Env file:', loaded || 'không thấy .env, chỉ đọc Environment Variables');
console.log('Mode:', process.env.NODE_ENV || 'development');
console.log('Storage:', status.storage.mode, '-', status.storage.dataRoot);
console.log('DB file:', storage.DB_FILE);
console.log('');

for (const item of status.checks) {
  const icon = item.status === 'ok' ? '✅' : item.status === 'warn' ? '⚠️ ' : '❌';
  console.log(`${icon} ${item.label}: ${item.message}`);
}

const errors = status.checks.filter(x => x.status === 'error');
const warnings = status.checks.filter(x => x.status === 'warn');
console.log('');
console.log(`Tổng kết: ${errors.length} lỗi, ${warnings.length} cảnh báo.`);

if (errors.length) {
  console.log('Sửa các dòng ❌ trước khi public web thật. Xem DEPLOY_PRODUCTION.md và DATABASE_GUIDE.md.');
  process.exit(1);
}
if (warnings.length) {
  console.log('Có cảnh báo ⚠️ nhưng vẫn có thể chạy local/test. Khi public nên xử lý hết.');
}
