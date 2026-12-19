'use strict';
const crypto = require('crypto');

// Session keys are intentionally RAM-only unless QTB_BYOK_MASTER_KEY is configured.
const sessionVault = new Map();
const SUPPORTED = new Set(['runway']);

function now(){ return new Date().toISOString(); }
function masterKey(){
  const raw=String(process.env.QTB_BYOK_MASTER_KEY||'').trim();
  if(!raw) return null;
  return crypto.createHash('sha256').update(raw).digest();
}
function keyId(userId, provider){ return `${String(userId)}:${String(provider)}`; }
function mask(v){ const s=String(v||''); return s.length<9?'••••••••':`${s.slice(0,4)}••••${s.slice(-4)}`; }
function ensureStore(db){ if(!Array.isArray(db.byokCredentials)) db.byokCredentials=[]; return db.byokCredentials; }
function encrypt(value){
  const key=masterKey(); if(!key) throw new Error('Chưa cấu hình QTB_BYOK_MASTER_KEY để lưu API key lâu dài.');
  const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  const body=Buffer.concat([cipher.update(String(value),'utf8'),cipher.final()]);
  const tag=cipher.getAuthTag();
  return {alg:'aes-256-gcm',iv:iv.toString('base64'),tag:tag.toString('base64'),data:body.toString('base64')};
}
function decrypt(blob){
  const key=masterKey(); if(!key) throw new Error('QTB_BYOK_MASTER_KEY chưa sẵn sàng.');
  const decipher=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(blob.iv,'base64'));
  decipher.setAuthTag(Buffer.from(blob.tag,'base64'));
  return Buffer.concat([decipher.update(Buffer.from(blob.data,'base64')),decipher.final()]).toString('utf8');
}
function save(db,userId,provider,apiKey,{persist=false,configId='',label=''}={}){
  provider=String(provider||'').toLowerCase(); apiKey=String(apiKey||'').trim();
  if(!SUPPORTED.has(provider)) throw new Error('Provider BYOK chưa được hỗ trợ.');
  if(apiKey.length<12) throw new Error('API key không hợp lệ.');
  const meta={provider,masked:mask(apiKey),configId:String(configId||'').trim(),label:String(label||'').slice(0,80),updatedAt:now()};
  const rows=ensureStore(db); const idx=rows.findIndex(x=>x.userId===userId&&x.provider===provider);
  // Validate/encrypt before placing a key in RAM so a failed persistent save has no side effect.
  let encrypted=null;
  if(persist) encrypted=encrypt(apiKey);
  sessionVault.set(keyId(userId,provider),{apiKey,...meta});
  if(persist){
    const row={userId,provider,masked:meta.masked,configId:meta.configId,label:meta.label,encrypted,updatedAt:meta.updatedAt};
    if(idx>=0) rows[idx]=row; else rows.push(row);
  }else if(idx>=0){ rows.splice(idx,1); }
  return {...meta,mode:persist?'encrypted':'session',persistent:!!persist};
}
function remove(db,userId,provider){
  provider=String(provider||'').toLowerCase(); sessionVault.delete(keyId(userId,provider));
  const rows=ensureStore(db); const before=rows.length; db.byokCredentials=rows.filter(x=>!(x.userId===userId&&x.provider===provider));
  return {removed:true,persistentRemoved:before!==db.byokCredentials.length};
}
function get(db,userId,provider){
  provider=String(provider||'').toLowerCase();
  const live=sessionVault.get(keyId(userId,provider)); if(live) return {...live,source:'session'};
  const row=ensureStore(db).find(x=>x.userId===userId&&x.provider===provider);
  if(!row||!row.encrypted) return null;
  try { return {apiKey:decrypt(row.encrypted),provider,rowConfigId:row.configId,configId:row.configId||'',masked:row.masked,label:row.label||'',updatedAt:row.updatedAt,source:'encrypted'}; }
  catch(_){ return null; }
}
function list(db,userId){
  const providers=new Set();
  for(const k of sessionVault.keys()) if(k.startsWith(String(userId)+':')) providers.add(k.split(':').slice(1).join(':'));
  for(const row of ensureStore(db)) if(row.userId===userId) providers.add(row.provider);
  return [...providers].map(provider=>{
    const live=sessionVault.get(keyId(userId,provider));
    if(live) return {provider,masked:live.masked,configId:live.configId||'',label:live.label||'',mode:'session',persistent:false,updatedAt:live.updatedAt};
    const row=ensureStore(db).find(x=>x.userId===userId&&x.provider===provider);
    return {provider,masked:row?.masked||'••••',configId:row?.configId||'',label:row?.label||'',mode:'encrypted',persistent:true,updatedAt:row?.updatedAt||null,available:!!masterKey()};
  });
}
function status(){ return {persistentStorageAvailable:!!masterKey(),supported:[...SUPPORTED],sessionKeys:sessionVault.size}; }
module.exports={save,remove,get,list,status,mask};
