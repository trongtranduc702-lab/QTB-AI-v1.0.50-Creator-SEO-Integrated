'use strict';

const fs = require('fs');
const path = require('path');
const storage = require('../storage');

const FILE = path.join(storage.DATA_ROOT, 'smart-media-cache.json');
const HARD_MAX_MS = 48 * 60 * 60 * 1000;
function ttlMs() {
  const requested = Math.max(60_000, Number(process.env.QTB_SMART_MEDIA_CACHE_TTL_MS || HARD_MAX_MS));
  return Math.min(HARD_MAX_MS, requested);
}
function read() {
  try { const x = JSON.parse(fs.readFileSync(FILE, 'utf8')); return x && typeof x === 'object' ? x : {}; }
  catch (_) { return {}; }
}
function write(data) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive:true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, FILE);
  } catch (_) {}
}
function localOutputExists(url) {
  if (!url) return false;
  if (/^https?:\/\//i.test(String(url))) return true;
  try { const p = storage.resolvePublicUrlPath(String(url)); return fs.existsSync(p) && fs.statSync(p).size > 0; }
  catch (_) { return false; }
}
function sweep(data = read()) {
  const cutoff = Date.now() - ttlMs();
  let changed = false;
  for (const [key, row] of Object.entries(data)) {
    const at = Number(row?.createdAt || 0);
    if (!at || at < cutoff || !localOutputExists(row?.outputUrl)) { delete data[key]; changed = true; }
  }
  if (changed) write(data);
  return data;
}
function get(key) {
  const k = String(key || ''); if (!k) return null;
  const data = sweep();
  const row = data[k];
  if (!row) return null;
  return { ...row, cacheHit:true };
}
function set(key, value = {}) {
  const k = String(key || ''); if (!k || !value.outputUrl) return false;
  const data = sweep();
  data[k] = { outputUrl:String(value.outputUrl), kind:String(value.kind || 'media'), createdAt:Date.now(), leaderId:String(value.leaderId || '') };
  const keys = Object.keys(data);
  if (keys.length > 1000) keys.sort((a,b)=>Number(data[a]?.createdAt||0)-Number(data[b]?.createdAt||0)).slice(0, keys.length - 1000).forEach(x=>delete data[x]);
  write(data); return true;
}
function del(key) { const data=read(); if (data[String(key||'')]) { delete data[String(key||'')]; write(data); return true; } return false; }
function stats() { const data=sweep(); return { entries:Object.keys(data).length, ttlHours:ttlMs()/3600000, file:FILE }; }
module.exports = { get, set, del, sweep, stats, ttlMs, HARD_MAX_MS };
