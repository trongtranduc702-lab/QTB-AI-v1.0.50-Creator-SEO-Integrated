/* QTB.AI — shared mobile, draft and processing UX */
(function(){
  'use strict';
  const state={pendingWrites:0};
  const MAINTENANCE_MESSAGE='Tính năng đang trong quá trình sửa chữa và nâng cấp. Quý khách vui lòng chờ trong thời gian tới. Cảm ơn quý khách!';
  let apiStatus={loaded:false,ai:false,video:false,image:false,audio:false,vietsub:false,tts:false};
  let apiStatusPromise=null;

  function ensureMaintenanceUi(){
    if(document.getElementById('qtbMaintenanceModal'))return;
    const style=document.createElement('style');
    style.textContent=`
      .qtb-maint-overlay{position:fixed;inset:0;z-index:100000;display:none;align-items:center;justify-content:center;padding:20px;background:rgba(3,5,18,.74);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
      .qtb-maint-overlay.open{display:flex}.qtb-maint-card{width:min(460px,100%);position:relative;overflow:hidden;border:1px solid rgba(139,92,246,.34);border-radius:22px;background:linear-gradient(145deg,rgba(16,18,42,.98),rgba(8,10,28,.98));box-shadow:0 30px 90px rgba(0,0,0,.55),0 0 42px rgba(124,58,237,.16);padding:26px}
      .qtb-maint-card:before{content:'';position:absolute;inset:-1px;background:radial-gradient(circle at 8% 0%,rgba(34,211,238,.14),transparent 34%),radial-gradient(circle at 100% 100%,rgba(139,92,246,.20),transparent 42%);pointer-events:none}.qtb-maint-inner{position:relative;z-index:1}
      .qtb-maint-icon{width:58px;height:58px;border-radius:17px;display:grid;place-items:center;font-size:27px;background:linear-gradient(135deg,rgba(124,58,237,.25),rgba(34,211,238,.15));border:1px solid rgba(165,180,252,.2);box-shadow:inset 0 0 25px rgba(124,58,237,.12)}
      .qtb-maint-card h3{margin:18px 0 9px;color:#f8fafc;font-size:22px;line-height:1.25}.qtb-maint-card p{margin:0;color:#b8c1d9;font-size:14px;line-height:1.75}.qtb-maint-badge{display:inline-flex;align-items:center;gap:7px;margin-top:16px;padding:7px 11px;border-radius:999px;border:1px solid rgba(34,211,238,.18);background:rgba(34,211,238,.07);color:#67e8f9;font-size:12px;font-weight:700}.qtb-maint-close{width:100%;margin-top:20px;border:0;border-radius:13px;padding:12px 16px;cursor:pointer;color:#fff;font-weight:800;background:linear-gradient(135deg,#7c3aed,#2563eb 58%,#06b6d4);box-shadow:0 14px 32px rgba(124,58,237,.28)}
    `;
    document.head.appendChild(style);
    const el=document.createElement('div');el.id='qtbMaintenanceModal';el.className='qtb-maint-overlay';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-labelledby','qtbMaintenanceTitle');
    el.innerHTML=`<div class="qtb-maint-card"><div class="qtb-maint-inner"><div class="qtb-maint-icon">🛠️</div><h3 id="qtbMaintenanceTitle">Tính năng đang nâng cấp</h3><p data-maint-msg>${MAINTENANCE_MESSAGE}</p><div class="qtb-maint-badge">✨ QTB.AI đang hoàn thiện trải nghiệm</div><button type="button" class="qtb-maint-close">Đã hiểu</button></div></div>`;
    document.body.appendChild(el);
    const close=()=>el.classList.remove('open');el.querySelector('.qtb-maint-close').addEventListener('click',close);el.addEventListener('click',e=>{if(e.target===el)close()});document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
  }
  function showMaintenance(message){ensureMaintenanceUi();const el=document.getElementById('qtbMaintenanceModal');const msg=el?.querySelector('[data-maint-msg]');if(msg)msg.textContent=message||MAINTENANCE_MESSAGE;if(el)el.classList.add('open')}
  function loadApiStatus(){
    if(apiStatusPromise)return apiStatusPromise;
    apiStatusPromise=fetch('/api/ai/status',{cache:'no-store'}).then(r=>r.json()).then(d=>{apiStatus={loaded:true,ai:!!d.aiReady,video:!!d.videoReady,image:!!d.imageReady,audio:!!d.audioReady,vietsub:!!d.vietsubReady,tts:!!d.ttsReady};return apiStatus}).catch(()=>{apiStatus.loaded=true;return apiStatus});
    return apiStatusPromise;
  }
  async function ensureApiReady(kind){const s=await loadApiStatus();const k=kind||'ai';if(s[k])return true;showMaintenance();return false}
  window.QTBMaintenance={show:showMaintenance,message:MAINTENANCE_MESSAGE,ensureApiReady,loadApiStatus,getStatus:()=>({...apiStatus})};
  const ready=(fn)=>document.readyState==='loading'?document.addEventListener('DOMContentLoaded',fn,{once:true}):fn();

  function ensureGlobalUi(){
    if(!document.querySelector('.qtb-global-progress')){
      const p=document.createElement('div');p.className='qtb-global-progress';p.setAttribute('aria-hidden','true');document.body.appendChild(p);
    }
    if(!document.querySelector('.qtb-net-pill')){
      const n=document.createElement('div');n.className='qtb-net-pill';n.setAttribute('role','status');n.textContent='Mất kết nối mạng — công việc đang làm vẫn được giữ';document.body.appendChild(n);
    }
  }
  function setNetwork(){
    const n=document.querySelector('.qtb-net-pill');if(!n)return;
    n.classList.toggle('show',!navigator.onLine);
    if(navigator.onLine){n.textContent='Đã có kết nối trở lại';n.style.background='rgba(6,78,59,.95)';setTimeout(()=>{n.classList.remove('show');n.textContent='Mất kết nối mạng — công việc đang làm vẫn được giữ';n.style.background='';},1800)}
  }
  function setGlobalBusy(on){
    state.pendingWrites=Math.max(0,state.pendingWrites+(on?1:-1));
    const p=document.querySelector('.qtb-global-progress');if(p)p.classList.toggle('show',state.pendingWrites>0);
  }

  // Track write requests only; polling and normal page reads stay quiet.
  const originalFetch=window.fetch?.bind(window);
  if(originalFetch){
    window.fetch=async function(input,init){
      const method=String(init?.method||'GET').toUpperCase();
      const track=!['GET','HEAD'].includes(method);
      if(track)setGlobalBusy(true);
      try{return await originalFetch(input,init)}finally{if(track)setGlobalBusy(false)}
    };
  }

  function normalizeHomeLinks(){
    document.querySelectorAll('a[href="/"],a[href="/index.html"],a[href="index.html"]').forEach(a=>a.setAttribute('href','/?skipIntro=1'));
  }
  function improveA11y(){
    document.querySelectorAll('#status,#statusBox,.status,.status-box').forEach(el=>{el.setAttribute('role','status');el.setAttribute('aria-live','polite')});
    document.querySelectorAll('.term').forEach(el=>el.setAttribute('aria-live','polite'));
    document.querySelectorAll('button.go,.gen-btn').forEach(btn=>btn.setAttribute('aria-describedby',btn.getAttribute('aria-describedby')||'statusText'));
  }

  function createTaskProgress(anchor){
    let box=document.querySelector('.qtb-task-progress');
    if(box)return box;
    box=document.createElement('div');box.className='qtb-task-progress';box.setAttribute('role','progressbar');box.setAttribute('aria-valuemin','0');box.setAttribute('aria-valuemax','100');box.setAttribute('aria-valuenow','0');
    box.innerHTML='<div class="qtb-task-progress-head"><b>Tiến trình ước tính</b><span data-v81-pct>0%</span></div><div class="qtb-task-progress-track"><div class="qtb-task-progress-fill"></div></div><div class="qtb-task-progress-meta"><span data-v81-stage>Đang chuẩn bị</span><span data-v81-time>0 giây</span></div>';
    (anchor?.parentNode||document.body).insertBefore(box,anchor?.nextSibling||null);
    return box;
  }
  const task={box:null,timer:null,startAt:0,value:0};
  function paint(value,stage,kind){
    if(!task.box)return;
    task.value=Math.max(0,Math.min(100,Math.round(value)));
    task.box.classList.add('show');task.box.classList.toggle('done',kind==='done');task.box.classList.toggle('failed',kind==='failed');
    task.box.querySelector('.qtb-task-progress-fill').style.width=task.value+'%';
    task.box.querySelector('[data-v81-pct]').textContent=task.value+'%';
    if(stage)task.box.querySelector('[data-v81-stage]').textContent=stage;
    task.box.setAttribute('aria-valuenow',String(task.value));
  }
  function startProgress(stage){
    if(!task.box)task.box=createTaskProgress(document.querySelector('#status,#statusBox,.status-box'));
    clearInterval(task.timer);task.startAt=Date.now();task.value=Math.max(task.value>0&&task.value<92?task.value:4,4);paint(task.value,stage||'Đang gửi yêu cầu');
    task.timer=setInterval(()=>{
      const elapsed=Math.floor((Date.now()-task.startAt)/1000);
      const ceiling=elapsed<20?62:elapsed<60?82:92;
      const step=elapsed<20?2:elapsed<60?1:.35;
      if(task.value<ceiling)paint(task.value+step);
      const t=task.box?.querySelector('[data-v81-time]');if(t)t.textContent=elapsed<60?elapsed+' giây':Math.floor(elapsed/60)+' phút '+(elapsed%60)+' giây';
    },1000);
  }
  function updateProgress(value,stage){if(!task.box)startProgress(stage);paint(Number.isFinite(Number(value))?Number(value):Math.min(92,task.value+1),stage)}
  function finishProgress(stage){clearInterval(task.timer);paint(100,stage||'Hoàn tất','done')}
  function failProgress(stage){clearInterval(task.timer);paint(Math.max(task.value,12),stage||'Không hoàn tất','failed')}
  function resetProgress(){clearInterval(task.timer);task.value=0;if(task.box){task.box.className='qtb-task-progress';task.box.setAttribute('aria-valuenow','0')}}
  window.QTBV81Progress={start:startProgress,update:updateProgress,finish:finishProgress,fail:failProgress,reset:resetProgress};

  function setupDraftIndicator(){
    const map=[
      {body:'qtb-page-download',save:'saveDownloadDraft'},
      {body:'qtb-page-vietsub',save:'saveVietsubDraft'},
      {body:'qtb-page-tts',save:'saveTTSDraft'}
    ];
    const cfg=map.find(x=>document.body.classList.contains(x.body));if(!cfg)return;
    const top=document.querySelector('.studio-actions,.top');if(!top)return;
    const badge=document.createElement('span');badge.className='qtb-draft-indicator';badge.innerHTML='✓ Đã lưu nháp';top.appendChild(badge);
    let timer;
    const save=()=>{clearTimeout(timer);timer=setTimeout(()=>{try{if(typeof window[cfg.save]==='function')window[cfg.save]();badge.classList.add('show');setTimeout(()=>badge.classList.remove('show'),1400)}catch(e){}},420)};
    document.addEventListener('input',e=>{if(e.target.matches('input,textarea,select'))save()},{passive:true});
    document.addEventListener('change',e=>{if(e.target.matches('input,textarea,select'))save()},{passive:true});
  }

  function observeBusyButtons(){
    const sync=()=>document.querySelectorAll('button').forEach(b=>{
      const busy=b.disabled&&/đang|tải|xử lý|tạo/i.test(b.textContent||'');b.setAttribute('aria-busy',busy?'true':'false');
    });
    sync();new MutationObserver(sync).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled']});
  }

  ready(()=>{
    ensureGlobalUi();ensureMaintenanceUi();loadApiStatus();normalizeHomeLinks();improveA11y();setupDraftIndicator();observeBusyButtons();setNetwork();
    window.addEventListener('offline',setNetwork);window.addEventListener('online',setNetwork);
  });
})();
