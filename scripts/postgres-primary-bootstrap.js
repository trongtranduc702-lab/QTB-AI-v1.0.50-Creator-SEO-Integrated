#!/usr/bin/env node
"use strict";
require('../server/services/env-loader').loadEnv();
const fs=require('fs'),path=require('path'); const storage=require('../server/storage');
(async()=>{
  const mode=String(process.env.DATA_BACKEND||'json').trim().toLowerCase();
  if(mode!=='postgres'){console.log('DATA_BACKEND=json: bỏ qua PostgreSQL primary bootstrap.');return;}
  if(!process.env.DATABASE_URL) throw new Error('DATA_BACKEND=postgres nhưng thiếu DATABASE_URL.');
  const pg=require('../server/services/postgres-store'); await pg.ensureSchema();
  let snap=await pg.loadSnapshot();
  if(!snap){
    if(!/^(1|true|yes)$/i.test(String(process.env.POSTGRES_PRIMARY_INIT_FROM_JSON||''))) throw new Error('PostgreSQL chưa có qtb_state. Chạy postgres:import hoặc bật POSTGRES_PRIMARY_INIT_FROM_JSON=1 lần đầu.');
    const {readDB}=require('../server/data/db'); const db=readDB(); await pg.importSnapshot(db,{replace:false}); snap=await pg.loadSnapshot();
  }
  if(!snap||!snap.payload) throw new Error('Không đọc được snapshot PostgreSQL.');
  storage.ensureWritableDirs(); fs.mkdirSync(path.dirname(storage.DB_FILE),{recursive:true}); const tmp=storage.DB_FILE+'.pgboot.tmp'; fs.writeFileSync(tmp,JSON.stringify(snap.payload,null,2)); fs.renameSync(tmp,storage.DB_FILE);
  console.log(`✅ PostgreSQL primary bootstrap revision=${snap.revision} schema=${snap.schemaVersion} -> runtime cache ${storage.DB_FILE}`);
  await pg.close();
})().catch(e=>{console.error('❌ PostgreSQL primary bootstrap:',e.message||e);process.exit(1)});
