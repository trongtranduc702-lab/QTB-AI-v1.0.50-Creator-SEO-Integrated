#!/usr/bin/env node
/**
 * QTB.AI — backup database JSON trước khi deploy/restart.
 * Chạy: npm run backup:data
 */
const fs = require('fs');
const path = require('path');
const storage = require('../server/storage');

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

storage.ensureWritableDirs();
const backupDir = path.join(storage.DATA_ROOT, 'backups');
fs.mkdirSync(backupDir, { recursive: true });

if (!fs.existsSync(storage.DB_FILE)) {
  console.log('⚠️  Chưa có database để backup:', storage.DB_FILE);
  process.exit(0);
}

const out = path.join(backupDir, `db-${stamp()}.json`);
fs.copyFileSync(storage.DB_FILE, out);

const bytes = fs.statSync(out).size;
console.log('✅ Đã backup database:');
console.log(out);
console.log(`Dung lượng: ${(bytes / 1024).toFixed(1)} KB`);
console.log('Gợi ý: chạy lệnh này trước mỗi lần deploy lớn hoặc trước khi sửa coin/user.');
