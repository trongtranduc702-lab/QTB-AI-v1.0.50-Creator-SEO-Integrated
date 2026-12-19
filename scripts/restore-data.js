#!/usr/bin/env node
const m=require('../server/services/backup-manager'); const name=process.argv[2];
if(!name){console.error('Dùng: npm run backup:restore -- db-....json RESTORE');process.exit(2)}
if(process.argv[3]!=='RESTORE'){console.error('Thiếu từ xác nhận RESTORE. Không thay đổi database.');process.exit(2)}
try{const r=m.restoreBackup(name,{confirmation:'RESTORE'});console.log('✅ Đã restore',r.restored);console.log('Safety backup:',r.safetyBackup);console.log('Hãy restart server.')}catch(e){console.error('❌',e.message);process.exit(1)}
