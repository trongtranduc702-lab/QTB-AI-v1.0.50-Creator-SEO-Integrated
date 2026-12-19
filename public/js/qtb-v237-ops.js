(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = n => Number(n || 0).toLocaleString('vi-VN');
  const money = n => fmt(Math.round(Number(n || 0))) + ' đ';
  const bytes = n => { n=Number(n||0); if(n<1024)return n+' B'; if(n<1048576)return (n/1024).toFixed(1)+' KB'; if(n<1073741824)return (n/1048576).toFixed(1)+' MB'; return (n/1073741824).toFixed(1)+' GB'; };
  const age = iso => { const t=new Date(iso).getTime(); if(!t)return '—'; const d=Math.max(0,Date.now()-t); if(d<60000)return 'vừa xong'; if(d<3600000)return Math.floor(d/60000)+' phút trước'; if(d<86400000)return Math.floor(d/3600000)+' giờ trước'; return new Date(t).toLocaleString('vi-VN'); };
  const headers = () => ({'Authorization':'Bearer '+(sessionStorage.getItem('qtb_admin_token')||''),'Content-Type':'application/json'});
  async function api(url, options={}) { const r=await fetch(url,{...options,headers:{...headers(),...(options.headers||{})}}); if(r.status===401){ sessionStorage.removeItem('qtb_admin_token'); location.reload(); throw new Error('Unauthorized'); } const d=await r.json(); if(!r.ok)throw new Error(d.error||'Request failed'); return d; }
  function metric(k,v,s=''){ return `<div class="ops-metric"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div><div class="s">${esc(s)}</div></div>`; }

  async function loadOverview(){
    if(!$('opsMetricGrid')) return;
    $('opsHealthStrip').textContent='Đang kiểm tra hệ thống...';
    try{
      const d=await api('/api/admin/ops/overview'); const h=d.health||{}, a=d.analytics||{}, req=h.requests5m||{}; window.__QTB_LAST_HEALTH_ALERTS=h.alerts||[];
      $('opsHealthStrip').classList.toggle('degraded',h.status!=='healthy');
      $('opsHealthStrip').textContent=(h.status==='healthy'?' Hệ thống ổn định':' Hệ thống cần kiểm tra')+` · uptime ${Math.floor((h.uptimeSeconds||0)/60)} phút · DB ${h.storage&&h.storage.dbWritable?'ghi được':'không ghi được'} · ${h.storage&&h.storage.persistent?'persistent storage':'local storage'}`+(h.alerts?.length?` · ${h.alerts.length} cảnh báo`:'');
      const prod=d.production||{}, core=prod.core||{}, worker=prod.worker||{}, mq=prod.queues?.media||{}, jobs=prod.jobs||{};
      if($('prodStatusBadge')) $('prodStatusBadge').textContent=prod.status==='healthy'?'Ổn':prod.status==='critical'?'Critical':'Cần kiểm tra';
      if($('prodMetricGrid')) $('prodMetricGrid').innerHTML=[
        metric('Core CPU',`${Math.round((Number(core.cpuLoadRatio)||0)*100)}%`,`pressure ${core.pressure||'—'}`),
        metric('Core RAM',`${Math.round((Number(core.memoryUsedRatio)||0)*100)}%`,`${bytes(core.freeMemoryBytes)} còn trống`),
        metric('Disk',`${Number(core.disk?.usedPct||0)}%`,`${bytes(core.disk?.freeBytes)} còn trống`),
        metric('Media queue',`${mq.active||0} chạy / ${mq.queued||0} chờ`,`limit ${mq.effectiveConcurrency||mq.concurrency||0}`),
        metric('Remote Worker',worker.ok?'Online':(worker.disabled?'Chưa cấu hình':'Offline'),worker.resource?`CPU ${Math.round((Number(worker.resource.cpuLoadRatio)||0)*100)}% · RAM ${Math.round((Number(worker.resource.memoryUsedRatio)||0)*100)}%`:(worker.error||worker.role||'')),
        metric('Job 24h',`${jobs.done24h||0} xong / ${jobs.failed24h||0} lỗi`,`${jobs.successRate24h||0}% thành công`)
      ].join('');
      if($('prodAlertList')) $('prodAlertList').innerHTML=(prod.alerts||[]).length?(prod.alerts||[]).map(x=>`<div class="ops-row ${esc(x.severity)}"><div><strong>${esc(x.code)}</strong><p>${esc(x.message)}</p></div><div class="meta">${esc(x.severity)}</div></div>`).join(''):'<div class="empty-msg"> Không có cảnh báo production.</div>';
      $('opsMetricGrid').innerHTML=[
        metric('User hoạt động hôm nay',fmt(a.users?.activeToday),`${fmt(a.users?.active7d)} trong 7 ngày`),
        metric('Job 7 ngày',fmt(a.jobs?.last7d),`${a.jobs?.successRate7d||0}% thành công`),
        metric('Doanh thu 7 ngày',money(a.revenue?.last7d),`${money(a.revenue?.last30d)} / 30 ngày`),
        metric('Coin dùng 7 ngày',fmt(a.coin?.charged7d),`${fmt(a.coin?.refunded7d)} đã hoàn`),
        metric('Lỗi đang mở',fmt(a.errors?.open),`${fmt(a.errors?.last24h)} lỗi ghi nhận hôm nay`),
        metric('API requests / 5m',fmt(req.requests),`${req.errors5xx||0} lỗi 5xx`),
        metric('Độ trễ trung bình',`${req.avgMs||0} ms`,`p95 ${req.p95Ms||0} ms`),
        metric('DB size',bytes(h.storage?.dbBytes),`RAM ${bytes(h.memory?.rssBytes)}`)
      ].join('');
      $('opsPerf').innerHTML=`<div class="ops-mini-bars"><div class="ops-bar-line"><span>Average</span><div class="ops-bar"><i style="width:${Math.min(100,(req.avgMs||0)/20)}%"></i></div><b>${req.avgMs||0} ms</b></div><div class="ops-bar-line"><span>P95</span><div class="ops-bar"><i style="width:${Math.min(100,(req.p95Ms||0)/30)}%"></i></div><b>${req.p95Ms||0} ms</b></div><div class="ops-bar-line"><span>Slow</span><div class="ops-bar"><i style="width:${Math.min(100,(req.slowRequests||0)*12)}%"></i></div><b>${req.slowRequests||0}</b></div></div>`;
      const tools=a.topTools||[], max=Math.max(1,...tools.map(x=>Number(x.coins)||0));
      $('opsTools').innerHTML=tools.length?`<div class="ops-mini-bars">${tools.map(x=>`<div class="ops-bar-line"><span>${esc(x.feature)}</span><div class="ops-bar"><i style="width:${Math.round((Number(x.coins)||0)/max*100)}%"></i></div><b>${fmt(x.coins)} Q</b></div>`).join('')}</div>`:'<div class="empty-msg">Chưa có dữ liệu Coin 7 ngày.</div>';
      const errs=d.recentErrors||[]; $('opsErrorCount').textContent=`${a.errors?.open||0} lỗi mở`;
      $('opsErrorList').innerHTML=errs.length?errs.map(e=>`<div class="ops-row ${e.resolved?'ok':'high'}"><div><strong>${e.resolved?' Đã xử lý':'● '+esc(e.name||'Error')}</strong><p>${esc(e.message)}<br><code>${esc(e.method)} ${esc(e.path)}</code>${e.requestId?' · request '+esc(e.requestId):''}</p></div><div class="meta">${age(e.createdAt)}${e.resolved?'':`<br><button class="ops-resolve" data-resolve-error="${esc(e.id)}">Đã xử lý</button>`}</div></div>`).join(''):'<div class="empty-msg"> Chưa ghi nhận lỗi server 5xx.</div>';
      const audits=d.adminAudit||[];
      $('opsAdminAudit').innerHTML=audits.length?audits.map(x=>`<div class="ops-row"><div><strong>${esc(x.action)}</strong><p>${esc(x.target||'')}${x.amount!=null?' · '+(x.amount>0?'+':'')+fmt(x.amount)+' Q':''}${x.note?' · '+esc(x.note):''}</p></div><div class="meta">${age(x.createdAt)}</div></div>`).join(''):'<div class="empty-msg">Chưa có hoạt động admin mới.</div>';
    }catch(e){ $('opsHealthStrip').classList.add('degraded'); $('opsHealthStrip').textContent=' Không tải được dữ liệu giám sát: '+e.message; }
  }

  async function loadCoinAudit(){
    if(!$('coinAuditMetrics')) return;
    try{
      const d=await api('/api/admin/coin-audit?limit=120'), s=d.summary||{};
      $('coinAuditMetrics').innerHTML=[metric('Tổng số dư',fmt(s.balanceTotal)+' Q',`${fmt(s.users)} user`),metric('Ledger net',fmt(s.ledgerNet)+' Q',`${fmt(s.ledgerRows)} giao dịch`),metric('Vấn đề',fmt(s.issues),`${fmt(s.high)} mức nghiêm trọng`),metric('Trạng thái',s.high?'Cần kiểm tra':'Ổn',s.high?'Có lỗi Coin mức cao':'Không có lỗi mức cao')].join('');
      $('coinIssueCount').textContent=fmt(s.issues||0);
      const issues=d.issues||[];
      $('coinIssueList').innerHTML=issues.length?issues.map(i=>`<div class="ops-row ${esc(i.severity)}"><div><strong>${esc(i.code)}</strong><p>${esc(i.message)}${i.userId?' · user '+esc(i.userId):''}${i.sourceId?' · source '+esc(i.sourceId):''}${i.balance!=null?' · '+fmt(i.balance)+' Q':''}</p></div><div class="meta">${esc(i.severity)}</div></div>`).join(''):'<div class="empty-msg"> Không phát hiện bất thường trong Coin ledger.</div>';
      $('coinLedgerBody').innerHTML=(d.recent||[]).map(r=>`<tr><td>${esc(new Date(r.createdAt||0).toLocaleString('vi-VN'))}</td><td><code>${esc(r.userId||'—')}</code></td><td>${esc(r.type||'—')}</td><td>${esc(r.feature||'—')}</td><td style="font-weight:800;color:${Number(r.delta)>=0?'#6ee7b7':'#fda4af'}">${Number(r.delta)>0?'+':''}${fmt(r.delta)}</td><td><code>${esc(r.sourceId||r.id||'—')}</code></td></tr>`).join('')||'<tr><td colspan="6" class="empty-msg">Chưa có ledger.</td></tr>';
    }catch(e){ $('coinIssueList').innerHTML='<div class="empty-msg"> '+esc(e.message)+'</div>'; }
  }
  document.addEventListener('click', async e=>{
    const b=e.target.closest('[data-resolve-error]'); if(b){ b.disabled=true; try{await api('/api/admin/ops/errors/'+encodeURIComponent(b.dataset.resolveError)+'/resolve',{method:'POST',body:'{}'}); loadOverview();}catch(err){b.disabled=false;} }
  });
  document.addEventListener('DOMContentLoaded',()=>{
    $('refreshOpsBtn')?.addEventListener('click',loadOverview);
    $('refreshCoinAuditBtn')?.addEventListener('click',loadCoinAudit);
  });
  window.QTBAdminOps={loadOverview,loadCoinAudit};
})();
