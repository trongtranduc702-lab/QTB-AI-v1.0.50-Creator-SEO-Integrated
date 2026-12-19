const { readDB, writeDB } = require('../data/db');
const runtimeLog = require('./runtime-logger');
function esc(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function template(row){ const btn=row.actionUrl?`<p><a href="${esc(row.actionUrl)}" style="display:inline-block;padding:12px 18px;border-radius:12px;background:#7c5cff;color:#fff;text-decoration:none;font-weight:700">Mở QTB.AI</a></p>`:''; return `<!doctype html><meta charset="utf-8"><div style="font-family:Arial,sans-serif;background:#090b12;color:#f5f6fb;padding:28px"><div style="max-width:560px;margin:auto"><div style="font-size:22px;font-weight:800;margin-bottom:22px">QTB.AI</div><h2>${esc(row.title)}</h2><p style="line-height:1.7;color:#c7cad6">${esc(row.message)}</p>${btn}<p style="color:#777d91;font-size:12px;margin-top:30px">Email tự động từ QTB.AI. Không gửi mật khẩu hoặc mã bí mật qua email.</p></div></div>`; }
async function send(row){
  const provider=String(process.env.EMAIL_PROVIDER||'console').toLowerCase();
  if(provider==='resend'){
    const key=String(process.env.RESEND_API_KEY||'').trim(), from=String(process.env.EMAIL_FROM||'QTB.AI <onboarding@resend.dev>').trim();
    if(!key) throw new Error('Thiếu RESEND_API_KEY');
    const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({from,to:[row.to],subject:row.title,html:template(row)})});
    if(!r.ok) throw new Error(`Resend HTTP ${r.status}`); return await r.json().catch(()=>({ok:true}));
  }
  if(provider==='webhook'){
    const url=String(process.env.EMAIL_WEBHOOK_URL||'').trim(); if(!url) throw new Error('Thiếu EMAIL_WEBHOOK_URL');
    const headers={'Content-Type':'application/json'}; if(process.env.EMAIL_WEBHOOK_SECRET) headers.Authorization=`Bearer ${process.env.EMAIL_WEBHOOK_SECRET}`;
    const r=await fetch(url,{method:'POST',headers,body:JSON.stringify({to:row.to,subject:row.title,text:row.message,html:template(row),type:row.type})}); if(!r.ok) throw new Error(`Email webhook HTTP ${r.status}`); return {ok:true};
  }
  console.log(`[email:${row.type}] ${row.to} — ${row.title}`); return {console:true};
}
async function drain(limit=10){ const db=readDB(); db.notificationOutbox=Array.isArray(db.notificationOutbox)?db.notificationOutbox:[]; const rows=db.notificationOutbox.filter(x=>x.channel==='email'&&['pending','retry'].includes(x.status)).slice(0,Math.max(1,Math.min(50,limit))); let sent=0,failed=0;
  for(const row of rows){ row.attempts=Number(row.attempts||0)+1; row.lastAttemptAt=new Date().toISOString(); try{const result=await send(row); row.status='sent'; row.sentAt=new Date().toISOString(); row.providerResult=result&&result.id?{id:result.id}:undefined; sent++;}catch(e){row.lastError=String(e&&e.message||e).slice(0,300); row.status=row.attempts>=3?'failed':'retry'; failed++; runtimeLog.write('warn','email_delivery_failed',{type:row.type,message:row.lastError});} }
  if(rows.length) writeDB(db); return {processed:rows.length,sent,failed}; }
let timer=null; function start(){ if(timer||/^(0|false|off)$/i.test(String(process.env.EMAIL_WORKER_ENABLED||'1'))) return; const ms=Math.max(15000,Number(process.env.EMAIL_WORKER_INTERVAL_MS||30000)); timer=setInterval(()=>drain(10).catch(()=>{}),ms); timer.unref(); setTimeout(()=>drain(10).catch(()=>{}),1500).unref(); }
module.exports={drain,start,template};
