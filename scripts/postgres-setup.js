#!/usr/bin/env node
require('../server/services/env-loader');
(async()=>{try{const pg=require('../server/services/postgres-store'); await pg.ensureSchema(); console.log('✅ PostgreSQL schema QTB.AI đã sẵn sàng.'); await pg.close();}catch(e){console.error('❌',e.message||e);process.exit(1);}})();
