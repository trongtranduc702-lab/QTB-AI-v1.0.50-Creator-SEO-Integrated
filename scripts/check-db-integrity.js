#!/usr/bin/env node
'use strict';
const fs=require('fs');
const storage=require('../server/storage');
// CLEAN packages omit runtime db.json by design. A real first boot creates it,
// so the integrity check mirrors that behavior instead of failing a fresh install.
if(!fs.existsSync(storage.DB_FILE)) require('../server/data/db').readDB();
const m=require('../server/services/backup-manager');
const r=m.integrityCheck();
if(!r.ok){console.error('❌ Database integrity lỗi:',r.issues.join('; '));process.exit(1)}
console.log(`✅ Database integrity OK · ${(r.bytes/1024).toFixed(1)} KB · users ${r.counts.users} · jobs ${r.counts.jobs} · ledger ${r.counts.ledger}`);
