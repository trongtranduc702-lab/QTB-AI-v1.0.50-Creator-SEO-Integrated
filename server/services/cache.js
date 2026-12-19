"use strict";
const runtimeLog = require("./runtime-logger");
const memory = new Map();
let redisClient = null;
let redisConnectPromise = null;
function clean(v){ return String(v||"").trim(); }
function backend(){
  const explicit=clean(process.env.CACHE_BACKEND).toLowerCase();
  if(explicit) return explicit;
  if(clean(process.env.UPSTASH_REDIS_REST_URL) && clean(process.env.UPSTASH_REDIS_REST_TOKEN)) return "upstash";
  if(clean(process.env.REDIS_URL)) return "redis";
  return "memory";
}
function memGet(key){ const r=memory.get(key); if(!r)return null; if(r.expireAt && r.expireAt<Date.now()){memory.delete(key);return null;} return r.value; }
function memSet(key,value,ttlSec){ memory.set(key,{value,expireAt:ttlSec?Date.now()+ttlSec*1000:0}); if(memory.size>1000){const first=memory.keys().next().value;memory.delete(first);} }
async function redis(){
  if(redisClient) return redisClient;
  if(redisConnectPromise) return redisConnectPromise;
  redisConnectPromise=(async()=>{
    let mod; try{mod=require("redis");}catch(e){const err=new Error("CACHE_BACKEND=redis cần package 'redis'. Chạy: npm install redis");err.code="REDIS_DRIVER_MISSING";throw err;}
    const client=mod.createClient({url:process.env.REDIS_URL});
    client.on("error",e=>runtimeLog.write("warn","redis_error",{message:String(e.message||e).slice(0,180)}));
    await client.connect(); redisClient=client; return client;
  })().finally(()=>{redisConnectPromise=null});
  return redisConnectPromise;
}
async function upstash(command,args=[]){
  const base=clean(process.env.UPSTASH_REDIS_REST_URL).replace(/\/$/,""); const token=clean(process.env.UPSTASH_REDIS_REST_TOKEN);
  if(!base||!token) throw new Error("Thiếu UPSTASH_REDIS_REST_URL/TOKEN");
  const body=[command,...args]; const r=await fetch(base,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify(body)});
  if(!r.ok) throw new Error(`Upstash HTTP ${r.status}`); const j=await r.json(); if(j.error) throw new Error(j.error); return j.result;
}
async function get(key){
  const b=backend(); if(b==="memory")return memGet(key);
  if(b==="upstash")return await upstash("GET",[key]);
  if(b==="redis")return await (await redis()).get(key);
  return null;
}
async function set(key,value,ttlSec=10){
  const b=backend(); if(b==="memory"){memSet(key,value,ttlSec);return true;}
  if(b==="upstash"){await upstash("SET",[key,value,"EX",String(Math.max(1,ttlSec))]);return true;}
  if(b==="redis"){await (await redis()).set(key,value,{EX:Math.max(1,ttlSec)});return true;} return false;
}
async function del(key){ const b=backend(); if(b==="memory"){memory.delete(key);return true;} if(b==="upstash"){await upstash("DEL",[key]);return true;} if(b==="redis"){await (await redis()).del(key);return true;} return false; }
async function withCache(key,ttlSec,producer){ try{const hit=await get(key);if(hit!=null)return {value:JSON.parse(hit),hit:true,backend:backend()};}catch(e){runtimeLog.write("warn","cache_get_failed",{backend:backend(),message:String(e.message||e).slice(0,180)});} const value=await producer(); try{await set(key,JSON.stringify(value),ttlSec);}catch(e){runtimeLog.write("warn","cache_set_failed",{backend:backend(),message:String(e.message||e).slice(0,180)});} return {value,hit:false,backend:backend()}; }
async function health(){ const b=backend(), started=Date.now(); if(b==="memory")return {ok:true,configured:true,backend:b,latencyMs:0,entries:memory.size}; try{ if(b==="upstash")await upstash("PING"); else if(b==="redis")await (await redis()).ping(); else return {ok:false,configured:false,backend:b,error:"CACHE_BACKEND không hỗ trợ"}; return {ok:true,configured:true,backend:b,latencyMs:Date.now()-started}; }catch(e){return {ok:false,configured:true,backend:b,error:String(e.code||e.message||e).slice(0,180)};} }
async function close(){ if(redisClient){try{await redisClient.quit();}catch(_){} redisClient=null;} }
module.exports={backend,get,set,del,withCache,health,close};
