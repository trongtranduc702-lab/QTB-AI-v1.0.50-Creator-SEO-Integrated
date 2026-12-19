#!/usr/bin/env node
require('../server/services/env-loader');
(async()=>{try{const pg=require('../server/services/postgres-store'); const h=await pg.health(); console.log(JSON.stringify(h,null,2)); if(h.configured&&!h.ok)process.exit(1); await pg.close();}catch(e){console.error('❌',e.message||e);process.exit(1);}})();
