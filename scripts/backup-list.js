#!/usr/bin/env node
const m=require('../server/services/backup-manager'); const rows=m.listBackups(50); if(!rows.length){console.log('Chưa có backup.');process.exit(0)}
for(const r of rows) console.log(`${r.createdAt}  ${(r.bytes/1024).toFixed(1)} KB  ${r.reason}  ${r.name}`);
