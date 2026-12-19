'use strict';

const http = require('http');
const https = require('https');

function enabled() {
  return /^https?:\/\//i.test(String(process.env.QTB_MEDIA_WORKER_URL || '').trim());
}
function role() {
  const value = String(process.env.QTB_NODE_ROLE || 'all').trim().toLowerCase();
  return ['all','core','worker'].includes(value) ? value : 'all';
}
function token() { return String(process.env.QTB_MEDIA_WORKER_TOKEN || '').trim(); }
function baseUrl() { return String(process.env.QTB_MEDIA_WORKER_URL || '').trim().replace(/\/+$/, ''); }
function configuration() {
  const url=baseUrl(); const isHttps=/^https:\/\//i.test(url); const configured=enabled(); const r=role();
  const problems=[]; if(r==='core'&&!configured)problems.push('Core mode cần QTB_MEDIA_WORKER_URL để không fallback local.');
  if(configured&&!token())problems.push('Thiếu QTB_MEDIA_WORKER_TOKEN.');
  if(process.env.NODE_ENV==='production'&&configured&&!isHttps&&!/^(1|true|yes)$/i.test(String(process.env.QTB_ALLOW_INSECURE_WORKER_HTTP||'')))problems.push('Production media worker nên dùng HTTPS hoặc private tunnel; HTTP cần QTB_ALLOW_INSECURE_WORKER_HTTP=1.');
  return {role:r,enabled:configured,url,urlProtocol:configured?(isHttps?'https':'http'):null,tokenConfigured:!!token(),previousTokenConfigured:!!String(process.env.QTB_MEDIA_WORKER_TOKEN_PREVIOUS||'').trim(),noLocalFallback:r==='core',ok:problems.length===0,problems};
}
function timeoutMs() {
  const n = Number(process.env.QTB_MEDIA_WORKER_HTTP_TIMEOUT_MS || 8000);
  return Math.max(1000, Math.min(30000, Number.isFinite(n) ? Math.floor(n) : 8000));
}
function request(method, pathname, body) {
  return new Promise((resolve, reject) => {
    if (!enabled()) return resolve({ ok:false, disabled:true, error:'Remote media worker chưa được cấu hình.' });
    const url = new URL(baseUrl() + pathname);
    const payload = body == null ? '' : JSON.stringify(body);
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(url, {
      method,
      timeout:timeoutMs(),
      headers:{
        'content-type':'application/json',
        'content-length':Buffer.byteLength(payload),
        'x-qtb-worker-token':token(),
        'x-qtb-worker-auth-version':'2'
      }
    }, (res) => {
      const chunks=[];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        let data={};
        try { data=JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (_) {}
        resolve({ ok:res.statusCode >= 200 && res.statusCode < 300, status:res.statusCode, ...data });
      });
    });
    req.on('timeout', () => req.destroy(new Error('Remote media worker timeout.')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
async function health() {
  if (!enabled()) return { ok:false, disabled:true, role:role() };
  try { return await request('GET','/internal/media-worker/v1/health'); }
  catch (error) { return { ok:false, error:error.message || String(error) }; }
}
async function startVietsub(jobId, options={}) {
  try {
    return await request('POST', `/internal/media-worker/v1/vietsub/${encodeURIComponent(jobId)}/start`, { force:!!options.force });
  } catch (error) { return { ok:false, error:error.message || String(error) }; }
}
async function cancelVietsub(jobId) {
  try { return await request('POST', `/internal/media-worker/v1/vietsub/${encodeURIComponent(jobId)}/cancel`, {}); }
  catch (error) { return { ok:false, error:error.message || String(error) }; }
}
async function storageProbe(relativePath, sha256) {
  try { return await request('POST', '/internal/media-worker/v1/storage-probe', { relativePath, sha256 }); }
  catch (error) { return { ok:false, error:error.message || String(error) }; }
}
module.exports={ enabled, role, token, baseUrl, configuration, timeoutMs, health, startVietsub, cancelVietsub, storageProbe };
