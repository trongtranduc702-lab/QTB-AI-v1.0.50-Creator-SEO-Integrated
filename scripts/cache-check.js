#!/usr/bin/env node
require('../server/services/env-loader').loadEnv();
(async()=>{const c=require('../server/services/cache');const h=await c.health();console.log(JSON.stringify(h,null,2));if(!h.ok&&String(process.env.CACHE_STRICT||'0')==='1')process.exitCode=1;await c.close();})().catch(e=>{console.error(e);process.exit(1)});
