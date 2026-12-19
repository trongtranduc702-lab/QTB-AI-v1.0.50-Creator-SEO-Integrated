#!/usr/bin/env node
"use strict";
require('../server/services/env-loader').loadEnv();
const base=String(process.env.LOAD_TEST_URL||'http://127.0.0.1:3000').replace(/\/$/,''); const endpoint=String(process.env.LOAD_TEST_PATH||'/healthz'); const concurrency=Math.max(1,Math.min(100,Number(process.env.LOAD_TEST_CONCURRENCY||20))); const duration=Math.max(1,Math.min(120,Number(process.env.LOAD_TEST_SECONDS||8)));
if(!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(base)&&!/^(1|true|yes)$/i.test(String(process.env.LOAD_TEST_ALLOW_REMOTE||''))){console.error('❌ Chặn load test remote. Nếu thật sự muốn chạy, đặt LOAD_TEST_ALLOW_REMOTE=1.');process.exit(2)}
const lat=[],status={},end=Date.now()+duration*1000;let ok=0,fail=0,total=0;
async function worker(){while(Date.now()<end){const t=Date.now();try{const r=await fetch(base+endpoint,{headers:{'user-agent':'QTB-AI-load-test/2.45'}});await r.arrayBuffer();const ms=Date.now()-t;lat.push(ms);status[r.status]=(status[r.status]||0)+1;total++;if(r.ok)ok++;else fail++;}catch(e){lat.push(Date.now()-t);total++;fail++;}}}
(async()=>{await Promise.all(Array.from({length:concurrency},worker));lat.sort((a,b)=>a-b);const pct=p=>lat[Math.min(lat.length-1,Math.floor(lat.length*p))]||0;const out={url:base+endpoint,seconds:duration,concurrency,total,ok,fail,rps:Number((total/duration).toFixed(1)),p50Ms:pct(.5),p95Ms:pct(.95),p99Ms:pct(.99),statuses:status};console.log(JSON.stringify(out,null,2));if(fail/Math.max(1,total)>.05)process.exitCode=1;})();
