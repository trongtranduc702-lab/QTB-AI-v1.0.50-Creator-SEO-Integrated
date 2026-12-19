"use strict";
const fs=require("fs"); const path=require("path"); const storage=require("../storage");
function driver(){ return String(process.env.OBJECT_STORAGE_DRIVER||"local").trim().toLowerCase(); }
function config(){ return {driver:driver(), bucket:String(process.env.OBJECT_STORAGE_BUCKET||""), endpoint:String(process.env.OBJECT_STORAGE_ENDPOINT||""), publicBaseUrl:String(process.env.OBJECT_STORAGE_PUBLIC_BASE_URL||"").replace(/\/$/,"")}; }
function safeKey(key){ return String(key||"").replace(/\\/g,"/").replace(/^\/+/,"").split("/").filter(x=>x&&x!=="."&&x!=="..").join("/"); }
function localPath(key){ const k=safeKey(key); return path.join(storage.OUTPUTS_DIR,k); }
function publicUrl(key){ const k=safeKey(key); const c=config(); if(c.driver!=="local"&&c.publicBaseUrl) return `${c.publicBaseUrl}/${encodeURI(k)}`; return `/outputs/${k.split("/").map(encodeURIComponent).join("/")}`; }
function ensureLocalParent(key){ const p=localPath(key); fs.mkdirSync(path.dirname(p),{recursive:true}); return p; }
function deliveryUrl(urlPath){ const rel=String(urlPath||'').replace(/^\/+/, ''); const base=String(process.env.QTB_MEDIA_DELIVERY_BASE_URL||process.env.OBJECT_STORAGE_PUBLIC_BASE_URL||'').replace(/\/$/,''); if(base && /^(outputs|downloads|previews)\//.test(rel)) return `${base}/${rel.split('/').map(encodeURIComponent).join('/')}`; return `/${rel.split('/').map(encodeURIComponent).join('/')}`; }
function status(){ const c=config(); const issues=[]; if(c.driver!=="local"){ if(!c.bucket)issues.push("OBJECT_STORAGE_BUCKET"); if(!c.endpoint)issues.push("OBJECT_STORAGE_ENDPOINT"); } return {...c,ready:issues.length===0,missing:issues}; }
// v2.44 keeps local writes as the built-in driver. S3/R2 credentials are represented by env and can be cut over without changing URL/key conventions.
module.exports={driver,config,safeKey,localPath,publicUrl,deliveryUrl,ensureLocalParent,status};
