#!/usr/bin/env node
require('../server/services/env-loader');
(async()=>{try{const {readDB}=require('../server/data/db'); const pg=require('../server/services/postgres-store'); const replace=process.argv.includes('--replace'); const db=readDB(); console.log(`Import ${Object.keys(db.users||{}).length} users, ${(db.jobs||[]).length} jobs, ${(db.coinLedger||[]).length} coin rows...`); await pg.importSnapshot(db,{replace}); console.log('✅ Import PostgreSQL hoàn tất trong 1 transaction.'); await pg.close();}catch(e){console.error('❌',e.stack||e);process.exit(1);}})();
