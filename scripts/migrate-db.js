#!/usr/bin/env node
"use strict";
const fs = require("fs");
const storage = require("../server/storage");
const backup = require("../server/services/backup-manager");
const { applyMigrations, pendingMigrations, versionOf, CURRENT_SCHEMA_VERSION } = require("../server/migrations");
const pkg = require("../package.json");
const mode = process.argv.includes("--apply") ? "apply" : "check";
storage.ensureWritableDirs();
let db = { users: {}, requests: [], jobs: [], downloads: [], vietsubs: [], usage: [], coinLedger: [] };
if (fs.existsSync(storage.DB_FILE)) {
  db = JSON.parse(fs.readFileSync(storage.DB_FILE, "utf8") || "{}");
}
const before = versionOf(db);
const pending = pendingMigrations(db);
console.log(`QTB.AI DB schema: ${before} -> ${CURRENT_SCHEMA_VERSION}`);
if (!pending.length) { console.log("✅ Không có migration đang chờ."); process.exit(0); }
console.log("Đang chờ:", pending.map(m => `v${m.version}:${m.name}`).join(", "));
if (mode === "check") { console.log("ℹ️  Check-only: database chưa bị thay đổi."); process.exit(0); }
if (fs.existsSync(storage.DB_FILE)) {
  const b = backup.createBackup({ reason: `pre-migration-${pkg.version}`, retain: Number(process.env.BACKUP_RETENTION_DAYS || 14) });
  console.log("✅ Safety backup:", b.name);
}
const result = applyMigrations(db, { release: pkg.version });
const tmp = storage.DB_FILE + ".migration.tmp";
fs.writeFileSync(tmp, JSON.stringify(result.db, null, 2));
fs.renameSync(tmp, storage.DB_FILE);
const check = backup.integrityCheck(storage.DB_FILE);
if (!check.ok) throw new Error("Database lỗi sau migration: " + check.issues.join("; "));
console.log(`✅ Đã áp ${result.applied.length} migration; schema=${result.schemaVersion}`);
