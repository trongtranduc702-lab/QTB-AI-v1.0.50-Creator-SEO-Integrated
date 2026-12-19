"use strict";
const crypto = require("crypto");

function clean(v){ return String(v || "").trim(); }
function enabled(){ return !!clean(process.env.DATABASE_URL); }
function primaryEnabled(){ return enabled() && clean(process.env.DATA_BACKEND).toLowerCase()==="postgres"; }
function mirrorEnabled(){ return enabled() && (primaryEnabled() || /^(1|true|yes)$/i.test(clean(process.env.POSTGRES_MIRROR))); }
function requirePg(){
  try { return require("pg"); }
  catch (e) {
    const err = new Error("PostgreSQL driver chưa được cài. Chạy npm install để cài optional dependency 'pg'.");
    err.code = "PG_DRIVER_MISSING"; err.cause = e; throw err;
  }
}
let pool;
function getPool(){
  if (!enabled()) return null;
  if (!pool) {
    const { Pool } = requirePg();
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: Math.max(1, Number(process.env.PG_POOL_MAX || 10)),
      idleTimeoutMillis: Math.max(1000, Number(process.env.PG_IDLE_TIMEOUT_MS || 30000)),
      connectionTimeoutMillis: Math.max(1000, Number(process.env.PG_CONNECT_TIMEOUT_MS || 5000)),
      ssl: /^(1|true|yes)$/i.test(clean(process.env.PG_SSL)) ? { rejectUnauthorized: true } : undefined
    });
  }
  return pool;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS qtb_state (
  id smallint PRIMARY KEY CHECK (id = 1),
  revision bigint NOT NULL DEFAULT 0,
  app_version text NOT NULL,
  schema_version integer NOT NULL DEFAULT 0,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS qtb_users (
  user_id text PRIMARY KEY,
  email text,
  balance numeric(18,4) NOT NULL DEFAULT 0,
  plan_id text,
  created_at timestamptz,
  last_active timestamptz,
  payload jsonb NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS qtb_users_email_uq ON qtb_users (lower(email)) WHERE email IS NOT NULL AND email <> '';
CREATE INDEX IF NOT EXISTS qtb_users_last_active_idx ON qtb_users (last_active DESC);
CREATE TABLE IF NOT EXISTS qtb_coin_ledger (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  delta numeric(18,4) NOT NULL,
  type text,
  feature text,
  source_id text,
  created_at timestamptz,
  payload jsonb NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS qtb_coin_idempotency_uq ON qtb_coin_ledger(user_id, type, source_id) WHERE source_id IS NOT NULL AND source_id <> '';
CREATE INDEX IF NOT EXISTS qtb_coin_user_created_idx ON qtb_coin_ledger(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS qtb_jobs (
  id text PRIMARY KEY,
  user_id text,
  status text,
  provider text,
  model text,
  created_at timestamptz,
  updated_at timestamptz,
  payload jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS qtb_jobs_user_created_idx ON qtb_jobs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS qtb_jobs_status_created_idx ON qtb_jobs(status, created_at ASC);
CREATE TABLE IF NOT EXISTS qtb_payments (
  id text PRIMARY KEY,
  user_id text,
  status text,
  amount numeric(18,2) NOT NULL DEFAULT 0,
  invoice_id text,
  provider_ref text,
  created_at timestamptz,
  payload jsonb NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS qtb_payments_invoice_uq ON qtb_payments(invoice_id) WHERE invoice_id IS NOT NULL AND invoice_id <> '';
CREATE UNIQUE INDEX IF NOT EXISTS qtb_payments_provider_ref_uq ON qtb_payments(provider_ref) WHERE provider_ref IS NOT NULL AND provider_ref <> '';
CREATE INDEX IF NOT EXISTS qtb_payments_user_created_idx ON qtb_payments(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS qtb_admin_audit (
  id text PRIMARY KEY,
  actor text,
  action text,
  created_at timestamptz,
  payload jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS qtb_admin_audit_created_idx ON qtb_admin_audit(created_at DESC);
`;

async function ensureSchema(){ const p=getPool(); if(!p) throw new Error("DATABASE_URL chưa cấu hình."); await p.query(SCHEMA_SQL); }
function iso(v){ const d=new Date(v||Date.now()); return Number.isNaN(d.getTime()) ? null : d.toISOString(); }
function idOf(row,prefix){ return String(row && (row.id || row.sourceId || row.requestId) || `${prefix}_${crypto.randomUUID()}`); }
async function importSnapshot(db,{replace=false}={}){
  const p=getPool(); if(!p) throw new Error("DATABASE_URL chưa cấu hình."); await ensureSchema();
  const client=await p.connect();
  try {
    await client.query("BEGIN");
    if(replace){ await client.query("TRUNCATE qtb_users, qtb_coin_ledger, qtb_jobs, qtb_payments, qtb_admin_audit"); }
    for(const [userId,u] of Object.entries(db.users||{})){
      await client.query(`INSERT INTO qtb_users(user_id,email,balance,plan_id,created_at,last_active,payload) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)
        ON CONFLICT(user_id) DO UPDATE SET email=EXCLUDED.email,balance=EXCLUDED.balance,plan_id=EXCLUDED.plan_id,created_at=EXCLUDED.created_at,last_active=EXCLUDED.last_active,payload=EXCLUDED.payload`,
        [userId,u.email||null,Number(u.balance||0),u.subscription&&u.subscription.planId||"free",iso(u.createdAt),iso(u.lastActive),JSON.stringify(u)]);
    }
    for(const r of db.coinLedger||[]){ const id=idOf(r,"coin");
      await client.query(`INSERT INTO qtb_coin_ledger(id,user_id,delta,type,feature,source_id,created_at,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
        ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload,delta=EXCLUDED.delta,created_at=EXCLUDED.created_at`,[id,String(r.userId||""),Number(r.delta||0),r.type||null,r.feature||null,r.sourceId||null,iso(r.createdAt),JSON.stringify(r)]);
    }
    for(const j of db.jobs||[]){ const id=idOf(j,"job"); await client.query(`INSERT INTO qtb_jobs(id,user_id,status,provider,model,created_at,updated_at,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
      ON CONFLICT(id) DO UPDATE SET status=EXCLUDED.status,provider=EXCLUDED.provider,model=EXCLUDED.model,updated_at=EXCLUDED.updated_at,payload=EXCLUDED.payload`,[id,j.userId||null,j.status||null,j.provider||null,j.model||null,iso(j.createdAt),iso(j.updatedAt||j.completedAt||j.createdAt),JSON.stringify(j)]); }
    for(const r of db.requests||[]){ const id=idOf(r,"pay"); await client.query(`INSERT INTO qtb_payments(id,user_id,status,amount,invoice_id,provider_ref,created_at,payload) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
      ON CONFLICT(id) DO UPDATE SET status=EXCLUDED.status,amount=EXCLUDED.amount,invoice_id=EXCLUDED.invoice_id,provider_ref=EXCLUDED.provider_ref,payload=EXCLUDED.payload`,[id,r.userId||null,r.status||null,Number(r.amount||0),r.invoiceId||r.invoice||null,r.providerRef||r.sepayId||r.transactionId||null,iso(r.createdAt),JSON.stringify(r)]); }
    for(const r of db.adminAudit||[]){ const id=idOf(r,"audit"); await client.query(`INSERT INTO qtb_admin_audit(id,actor,action,created_at,payload) VALUES($1,$2,$3,$4,$5::jsonb)
      ON CONFLICT(id) DO UPDATE SET payload=EXCLUDED.payload`,[id,r.actor||null,r.action||null,iso(r.createdAt),JSON.stringify(r)]); }
    const schemaVersion=Number(db.meta&&db.meta.schemaVersion||0); const appVersion=require("../../package.json").version;
    await client.query(`INSERT INTO qtb_state(id,revision,app_version,schema_version,payload,updated_at) VALUES(1,1,$1,$2,$3::jsonb,now())
      ON CONFLICT(id) DO UPDATE SET revision=qtb_state.revision+1,app_version=EXCLUDED.app_version,schema_version=EXCLUDED.schema_version,payload=EXCLUDED.payload,updated_at=now()`,[appVersion,schemaVersion,JSON.stringify(db)]);
    await client.query("COMMIT");
  } catch(e){ await client.query("ROLLBACK"); throw e; } finally { client.release(); }
}
async function loadSnapshot(){ const p=getPool(); if(!p)return null; await ensureSchema(); const r=await p.query("SELECT revision,app_version,schema_version,payload,updated_at FROM qtb_state WHERE id=1"); if(!r.rows[0])return null; return {revision:Number(r.rows[0].revision||0),appVersion:r.rows[0].app_version,schemaVersion:Number(r.rows[0].schema_version||0),payload:r.rows[0].payload,updatedAt:r.rows[0].updated_at}; }
async function health(){
  if(!enabled()) return {configured:false,ok:true,mode:"json-local",primary:false};
  try { const p=getPool(); const started=Date.now(); const r=await p.query("SELECT now() AS now, current_database() AS db"); return {configured:true,ok:true,mode:primaryEnabled()?"postgres-primary":(mirrorEnabled()?"postgres-mirror":"postgres-ready"),primary:primaryEnabled(),latencyMs:Date.now()-started,database:r.rows[0].db}; }
  catch(e){ return {configured:true,ok:false,mode:"postgres-error",error:String(e.code||e.message||e).slice(0,180)}; }
}
let mirrorTimer=null, mirrorPending=null, mirrorInFlight=Promise.resolve();
function enqueueMirror(db){
  if(!mirrorEnabled()) return;
  mirrorPending=JSON.parse(JSON.stringify(db));
  if(mirrorTimer) return;
  mirrorTimer=setTimeout(()=>{ const snap=mirrorPending; mirrorPending=null; mirrorTimer=null; mirrorInFlight=mirrorInFlight.then(()=>importSnapshot(snap)).catch(e=>{ try{require("./runtime-logger").write("error",primaryEnabled()?"postgres_primary_write_failed":"postgres_mirror_failed",{code:e.code||"",message:String(e.message||e).slice(0,240)});}catch(_){} }); }, Math.max(primaryEnabled()?25:250,Number(process.env.POSTGRES_MIRROR_DEBOUNCE_MS||(primaryEnabled()?50:750))));
  if(mirrorTimer.unref) mirrorTimer.unref();
}
async function flushMirror(){ if(mirrorTimer){ clearTimeout(mirrorTimer); mirrorTimer=null; const snap=mirrorPending; mirrorPending=null; if(snap) mirrorInFlight=mirrorInFlight.then(()=>importSnapshot(snap)); } await mirrorInFlight; }
async function close(){ await flushMirror().catch(()=>{}); if(pool){ await pool.end(); pool=null; } }
module.exports={enabled,primaryEnabled,mirrorEnabled,getPool,ensureSchema,importSnapshot,loadSnapshot,health,enqueueMirror,flushMirror,close,SCHEMA_SQL};
