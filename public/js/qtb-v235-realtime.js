(()=>{
  'use strict';
  const VERSION='2.35.0';
  const $=(s,r=document)=>r.querySelector(s);
  const $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let me=null, stream=null, connectGeneration=0;

  async function getMe(){
    if(me)return me;
    try{me=await fetch('/auth/me',{cache:'no-store'}).then(r=>r.json());}catch(_){me={loggedIn:false};}
    return me;
  }

  function mountRealtimeBadge(){
    if($('.qtb-sync-state'))return;
    const el=document.createElement('div');el.className='qtb-sync-state';el.innerHTML='<i></i><span>Đang đồng bộ</span>';
    document.body.appendChild(el);
  }
  function syncState(ok,label){
    const el=$('.qtb-sync-state');if(!el)return;
    el.classList.toggle('is-live',!!ok);$('span',el).textContent=label||(ok?'Đồng bộ trực tiếp':'Đang kết nối lại');
  }

  function disconnectJobs(){connectGeneration++;stream?.close();stream=null;window.QTBRealtimeSnapshot=null;}
  async function connectJobs(){
    disconnectJobs();if(document.hidden||navigator.onLine===false||!('EventSource' in window))return;
    const token=connectGeneration;me=null;const a=await getMe();
    if(token!==connectGeneration||document.hidden||!a?.loggedIn||!a.user?.userId)return;
    const uid=String(a.user.userId);const current=new EventSource('/api/jobs/user/'+encodeURIComponent(uid)+'/stream');stream=current;
    current.addEventListener('jobs',e=>{if(current!==stream)return;try{const d=JSON.parse(e.data);window.QTBRealtimeJobs=d.jobs||[];window.QTBRealtimeSnapshot={userId:uid,at:Date.now(),jobs:d.jobs||[]};document.dispatchEvent(new CustomEvent('qtb:jobs-live',{detail:d}));syncState(true,'Đồng bộ trực tiếp')}catch{}});
    current.onopen=()=>syncState(true,'Đồng bộ trực tiếp');
    current.onerror=()=>{window.QTBRealtimeSnapshot=null;syncState(false,'Đang kết nối lại')};
  }
  document.addEventListener('visibilitychange',()=>document.hidden?disconnectJobs():connectJobs());
  window.addEventListener('offline',disconnectJobs);window.addEventListener('online',connectJobs);
  window.addEventListener('pagehide',disconnectJobs);window.addEventListener('pageshow',e=>{if(e.persisted)connectJobs()});

  async function mountUsage(){
    if(location.pathname!=='/'&&location.pathname!=='/index.html')return;
    const a=await getMe();if(!a?.loggedIn||!a.user?.userId)return;
    const hero=$('main')||document.body;if(!hero||$('#qtbUsage235'))return;
    const box=document.createElement('section');box.id='qtbUsage235';box.className='qtb-usage-235';
    box.innerHTML='<header><div><small>HOẠT ĐỘNG CỦA BẠN</small><strong>Usage & Coin</strong></div><a href="/history.html">Xem lịch sử →</a></header><div class="qtb-usage-grid"><div><span>Số dư</span><b data-u="balance">—</b><em>Coin</em></div><div><span>Hôm nay</span><b data-u="today">—</b><em>Coin đã dùng</em></div><div><span>Tháng này</span><b data-u="month">—</b><em>Coin đã dùng</em></div><div><span>Đang chạy</span><b data-u="running">—</b><em>job</em></div></div><div class="qtb-usage-features" data-u="features"></div>';
    const target=$('.qtb-page-content')||hero;target.appendChild(box);
    async function load(){
      if(document.hidden||navigator.onLine===false)return;
      try{const d=await fetch('/api/jobs/user/'+encodeURIComponent(a.user.userId)+'/dashboard',{cache:'no-store'}).then(r=>r.json());if(!d.success)return;
        $('[data-u="balance"]',box).textContent=d.balance.toLocaleString('vi-VN');$('[data-u="today"]',box).textContent=d.spentToday.toLocaleString('vi-VN');$('[data-u="month"]',box).textContent=d.spentMonth.toLocaleString('vi-VN');$('[data-u="running"]',box).textContent=(Number(d.status?.processing||0)+Number(d.status?.queued||0)).toLocaleString('vi-VN');
        const f=d.byFeature||{},items=Object.entries(f).sort((x,y)=>y[1]-x[1]).slice(0,4);$('[data-u="features"]',box).innerHTML=items.length?items.map(([k,v])=>`<span><i>${esc(k.toUpperCase())}</i><b>${Number(v).toLocaleString('vi-VN')} Coin</b></span>`).join(''):'<span class="is-empty">Chưa có dữ liệu sử dụng.</span>';
      }catch(_){ }
    }
    load();setInterval(load,30000);
  }

  function decorateQueue(){
    document.addEventListener('qtb:jobs-live',e=>{
      const jobs=e.detail?.jobs||[];
      $$('[data-job-id]').forEach(row=>{
        const j=jobs.find(x=>x.id===row.dataset.jobId);if(!j)return;
        const p=row.querySelector('[data-live-progress]');if(p){const n=j.status==='done'?100:Math.max(0,Math.min(100,Number(j.progress||0)));p.style.setProperty('--progress',n+'%');p.setAttribute('data-progress',n+'%');}
        const q=row.querySelector('[data-queue-pos]');if(q)q.textContent=j.status==='queued'&&j.queuePosition?`Hàng đợi #${j.queuePosition}`:'';
      });
    });
  }

  async function init(){document.documentElement.dataset.realtimeVersion=VERSION;mountRealtimeBadge();decorateQueue();await Promise.all([connectJobs(),mountUsage()]);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
  window.addEventListener('beforeunload',()=>{try{stream?.close()}catch(_){}});
})();
