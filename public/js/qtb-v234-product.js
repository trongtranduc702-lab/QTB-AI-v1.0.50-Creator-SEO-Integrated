(()=>{
  const VERSION='2.34.0';
  const $=(s,r=document)=>r.querySelector(s);
  const $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeParse=(v,f)=>{try{return JSON.parse(v)}catch{return f}};
  const now=()=>Date.now();

  // ── Drafts ────────────────────────────────────────────────────────────────
  const draftPages=new Set(['/','/index.html','/tts.html','/vietsub.html','/video60.html','/music.html','/background.html','/enhance.html','/download.html']);
  const draftKey='qtb:draft:v234:'+location.pathname;
  let draftTimer=0;
  const fieldKey=(el,i)=>el.id||el.name||el.getAttribute('aria-label')||('field-'+i);
  const draftFields=()=>$$('textarea,input,select').filter(el=>{
    if(!draftPages.has(location.pathname))return false;
    if(el.closest('[data-no-draft],.qtb-command,.qtb-notify-panel'))return false;
    const t=(el.type||'').toLowerCase();
    if(['file','password','hidden','submit','button','checkbox','radio','range','color'].includes(t))return false;
    if(t==='search'||el.autocomplete==='one-time-code')return false;
    return !!(el.id||el.name||el.tagName==='TEXTAREA');
  });
  function saveDraft(){
    const data={at:now(),values:{}};
    draftFields().forEach((el,i)=>{const v=el.value;if(v!==''&&v!=null)data.values[fieldKey(el,i)]=v});
    if(Object.keys(data.values).length)localStorage.setItem(draftKey,JSON.stringify(data));
    else localStorage.removeItem(draftKey);
  }
  function scheduleDraft(){clearTimeout(draftTimer);draftTimer=setTimeout(saveDraft,450)}
  function restoreDraft(){
    const d=safeParse(localStorage.getItem(draftKey),null);if(!d?.values)return;
    let restored=0;
    draftFields().forEach((el,i)=>{const k=fieldKey(el,i);if(Object.prototype.hasOwnProperty.call(d.values,k)&&!el.value){el.value=d.values[k];el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));restored++}});
    if(restored) setTimeout(()=>QTBNotify.push({type:'info',title:'Đã khôi phục bản nháp',message:`${restored} trường đã được khôi phục trên thiết bị này.`,dedupe:'draft-'+location.pathname}),450);
  }
  const QTBDrafts=window.QTBDrafts={
    save:saveDraft,
    clear(){localStorage.removeItem(draftKey)},
    clearAll(){Object.keys(localStorage).filter(k=>k.startsWith('qtb:draft:v234:')).forEach(k=>localStorage.removeItem(k))}
  };

  // ── Notifications ─────────────────────────────────────────────────────────
  let NKEY='qtb:notifications:v1027:guest';
  const SKEY='qtb:job-status:v234';
  const MAX_NOTICES=40;
  function notices(){try{const a=safeParse(localStorage.getItem(NKEY),[]);return Array.isArray(a)?a:[]}catch{return []}}
  function storeNotices(a){try{localStorage.setItem(NKEY,JSON.stringify(a.slice(0,MAX_NOTICES)))}catch{}}
  const QTBNotify=window.QTBNotify={
    push(n={}){
      let a=notices();
      if(n.dedupe&&a.some(x=>x.dedupe===n.dedupe&&now()-x.at<120000))return;
      a.unshift({id:'n_'+now()+'_'+Math.random().toString(36).slice(2,7),at:now(),read:false,type:n.type||'info',title:n.title||'QTB.AI',message:n.message||'',href:n.href||'',dedupe:n.dedupe||''});
      storeNotices(a);renderNoticeBadge();renderNoticeList();
    },
    markAll(){const a=notices().map(x=>({...x,read:true}));storeNotices(a);renderNoticeBadge();renderNoticeList()},
    clear(){storeNotices([]);renderNoticeBadge();renderNoticeList()}
  };
  function relative(ts){const s=Math.max(0,Math.floor((now()-ts)/1000));if(s<60)return'Vừa xong';if(s<3600)return Math.floor(s/60)+' phút trước';if(s<86400)return Math.floor(s/3600)+' giờ trước';return new Date(ts).toLocaleDateString('vi-VN')}
  function renderNoticeBadge(){const b=$('.qtb-notify-badge');if(!b)return;const n=notices().filter(x=>!x.read).length;b.textContent=n>9?'9+':String(n);b.hidden=!n}
  function renderNoticeList(){const box=$('.qtb-notify-list');if(!box)return;const a=notices();box.innerHTML=a.length?a.map(n=>`<a class="qtb-notice ${n.read?'':'is-unread'} ${esc(n.type)}" ${n.href?`href="${esc(n.href)}"`:'href="#"'} data-notice-id="${esc(n.id)}"><i></i><span><strong>${esc(n.title)}</strong><small>${esc(n.message)}</small><em>${esc(relative(n.at))}</em></span></a>`).join(''):'<div class="qtb-notice-empty">Chưa có thông báo mới.</div>';$$('[data-notice-id]',box).forEach(a=>a.addEventListener('click',()=>{const list=notices().map(n=>n.id===a.dataset.noticeId?{...n,read:true}:n);storeNotices(list);renderNoticeBadge()}))}
  function mountUtilityRail(){
    const existing=$('.qtb-utility-rail');
    if(existing)return existing;
    const rail=document.createElement('div');
    rail.className='qtb-utility-rail';
    rail.setAttribute('role','group');
    rail.setAttribute('aria-label','Tiện ích nhanh');
    document.body.appendChild(rail);
    return rail;
  }
  function mountNoticeCenter(){
    if($('.qtb-notify-center'))return;
    const root=document.createElement('div');root.className='qtb-notify-center';root.innerHTML=`<button class="qtb-notify-btn" type="button" aria-label="Thông báo" title="Thông báo"><span>🔔</span><b class="qtb-notify-badge" hidden></b></button><section class="qtb-notify-panel" hidden><header><div><strong>Thông báo</strong><small>Trạng thái công việc QTB.AI</small></div><button class="qtb-notify-close" type="button" aria-label="Đóng">×</button></header><div class="qtb-notify-actions"><button data-notify-read type="button">Đánh dấu đã đọc</button><button data-notify-clear type="button">Xóa tất cả</button></div><div class="qtb-notify-list"></div></section>`;
    mountUtilityRail().appendChild(root);const panel=$('.qtb-notify-panel',root),btn=$('.qtb-notify-btn',root);const close=()=>panel.hidden=true;btn.onclick=()=>{panel.hidden=!panel.hidden;if(!panel.hidden){renderNoticeList();QTBNotify.markAll()}};$('.qtb-notify-close',root).onclick=close;$('[data-notify-read]',root).onclick=()=>QTBNotify.markAll();$('[data-notify-clear]',root).onclick=()=>QTBNotify.clear();document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});renderNoticeBadge();renderNoticeList();
  }
  let polling=false,noticeUser='',noticeEpoch=0;
  const watchStarted=Date.now();
  const memoryStates=new Map();
  function changeNoticeUser(uid){
    if(uid===noticeUser)return;noticeUser=uid;noticeEpoch++;window.QTBJobReads?.clear();
    window.dispatchEvent(new CustomEvent('qtb:qubi-account',{detail:{userId:uid}}));
    NKEY='qtb:notifications:v1027:'+encodeURIComponent(uid||'guest');
    document.querySelector('.qubi-job-toast')?.remove();renderNoticeBadge();renderNoticeList();
  }
  function qubiNotice(n){
    QTBNotify.push({type:n.status==='done'?'success':'error',title:n.status==='done'?'Qubi · Công việc đã hoàn tất':'Qubi · Công việc gặp lỗi',message:n.title,href:n.href,dedupe:n.key+':'+n.status});
    window.dispatchEvent(new CustomEvent('qtb:job-state',{detail:{status:n.status,source:'notice'}}));
    let box=document.querySelector('.qubi-job-toast');if(!box){box=document.createElement('aside');box.className='qubi-job-toast';box.setAttribute('aria-label','Thông báo công việc');document.body.appendChild(box)}
    box.replaceChildren();const text=document.createElement('div');text.setAttribute('role','status');const title=document.createElement('strong');title.textContent=n.status==='done'?'Qubi · Kết quả đã sẵn sàng':'Qubi · Job gặp lỗi';const p=document.createElement('p');p.textContent=n.title;text.append(title,p);const a=document.createElement('a');a.href=n.href;a.textContent=n.status==='done'?'Xem / tải kết quả':'Xem lỗi / thử lại';const close=document.createElement('button');close.type='button';close.textContent='Đóng';close.onclick=()=>box.remove();box.append(text,a,close);
  }
  async function pollJobs(){
    if(document.hidden||polling||navigator.onLine===false)return;
    polling=true;const abort=new AbortController();const deadline=setTimeout(()=>abort.abort(),12000);
    try{
      const mr=await fetch('/auth/me',{cache:'no-store',signal:abort.signal});if(!mr.ok)return;const me=await mr.json();
      const id=me?.loggedIn?String(me.user?.userId||''):'';changeNoticeUser(id);if(!id)return;
      const epoch=noticeEpoch,uid=encodeURIComponent(id);
      const sources=[['ai','/api/jobs/user/'+uid,'jobs'],['download','/api/download/user/'+uid,'downloads'],['vietsub','/api/vietsub/user/'+uid,'vietsubs'],['media','/api/media-jobs/user/'+uid,'mediaJobs'],['creator','/api/video60/render-jobs?limit=50&userId='+uid,'jobs']];
      const groups=await Promise.all(sources.map(async([kind,url,field])=>{try{const live=window.QTBRealtimeSnapshot;const d=kind==='ai'&&live?.userId===id&&Date.now()-live.at<7000?{jobs:live.jobs}:await QTBJobReads.json(url);if(d.success===false||!Array.isArray(d[field]))return [];return d[field].map(j=>({...j,kind}))}catch{return []}}));
      if(epoch!==noticeEpoch||document.hidden)return;
      window.dispatchEvent(new CustomEvent('qtb:qubi-job-snapshot',{detail:{userId:id,rows:groups.flat()}}));
      const key='qtb:job-status:v1027:'+uid;
      let since=memoryStates.get(key+':since')||watchStarted;try{since=Number(localStorage.getItem(key+':since'))||since;localStorage.setItem(key+':since',String(since))}catch{}memoryStates.set(key+':since',since);
      const run=()=>{
        let prev=memoryStates.get(key)||{};try{prev=JSON.parse(localStorage.getItem(key)||'null')||prev}catch{}
        const result=window.QTBJobNotices.reconcile(prev,groups.flat(),Date.now(),since);
        memoryStates.set(key,result.next);try{localStorage.setItem(key,JSON.stringify(result.next))}catch{}
        result.events.forEach(qubiNotice);
      };
      // Serialize across tabs when supported; the stored snapshot dedupes reloads.
      if(navigator.locks?.request)await navigator.locks.request(key,run);else run();
    }catch(_){}finally{clearTimeout(deadline);polling=false}
  }
  window.addEventListener('storage',e=>{if(e.key===NKEY){renderNoticeBadge();renderNoticeList()}});

  // ── Command search ────────────────────────────────────────────────────────
  const commands=[
    ['Trang chủ','Chọn model và công cụ AI','/','⌂'],['Tải video','Tải video từ liên kết','/download.html','↓'],['Vietsub','Tạo phụ đề video','/vietsub.html','CC'],['Voice / TTS','Tạo giọng nói AI','/tts.html','◉'],['Audio Studio','Âm nhạc và âm thanh','/music.html','♫'],['Creator Studio','Tạo video dài & storyboard','/video60.html','▶'],['Threads City','Dán bài và dựng video ngắn','/threads.html','✦'],['Lịch sử','Theo dõi và thử lại công việc','/history.html','↻'],['Nạp Coin','Quản lý số dư QTB Coin','/coin-topup.html','★'],['Cài đặt','Tài khoản và thiết bị','/settings.html','⚙']
  ];
  function mountCommand(){
    if($('.qtb-command'))return;const root=document.createElement('div');root.className='qtb-command';root.hidden=true;root.innerHTML=`<div class="qtb-command-backdrop"></div><section class="qtb-command-box" role="dialog" aria-modal="true" aria-label="Tìm nhanh"><div class="qtb-command-input"><span>⌕</span><input type="search" autocomplete="off" placeholder="Tìm công cụ, trang, cài đặt…"><kbd>Esc</kbd></div><div class="qtb-command-results"></div><footer><span>↑↓ chọn</span><span>Enter mở</span><span>Ctrl K tìm nhanh</span></footer></section>`;document.body.appendChild(root);const input=$('input',root),results=$('.qtb-command-results',root);let active=0,visible=[];
    const close=()=>{root.hidden=true;input.value=''};const open=()=>{root.hidden=false;paint();setTimeout(()=>input.focus(),20)};
    function paint(){const q=input.value.trim().toLowerCase();visible=commands.filter(c=>!q||(c[0]+' '+c[1]).toLowerCase().includes(q));active=Math.min(active,Math.max(0,visible.length-1));results.innerHTML=visible.length?visible.map((c,i)=>`<a href="${c[2]}" class="${i===active?'is-active':''}"><i>${c[3]}</i><span><strong>${c[0]}</strong><small>${c[1]}</small></span><em>↵</em></a>`).join(''):'<div class="qtb-command-empty">Không tìm thấy mục phù hợp.</div>';$$('a',results).forEach((a,i)=>a.onmouseenter=()=>{active=i;paint()})}
    input.addEventListener('input',()=>{active=0;paint()});input.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();active=Math.min(active+1,visible.length-1);paint()}else if(e.key==='ArrowUp'){e.preventDefault();active=Math.max(0,active-1);paint()}else if(e.key==='Enter'&&visible[active]){location.href=visible[active][2]}else if(e.key==='Escape')close()});$('.qtb-command-backdrop',root).onclick=close;document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();root.hidden?open():close()}else if(e.key==='Escape'&&!root.hidden)close()});
    const quick=document.createElement('button');quick.type='button';quick.className='qtb-command-trigger';quick.setAttribute('aria-label','Tìm nhanh');quick.title='Tìm nhanh (Ctrl+K)';quick.innerHTML='<span>⌕</span><em>Tìm nhanh</em>';quick.onclick=open;mountUtilityRail().appendChild(quick);
  }

  // Public event bridge for the rest of the app.
  document.addEventListener('qtb:job-submitted',e=>{QTBDrafts.clear();QTBNotify.push({type:'info',title:'Đã gửi công việc',message:e.detail?.title||'QTB.AI đang bắt đầu xử lý.',href:'/history.html'})});
  document.addEventListener('qtb:job-retried',e=>QTBNotify.push({type:'info',title:'Đã thử lại công việc',message:e.detail?.title||'Một job mới đã được tạo.',href:'/history.html'}));
  document.addEventListener('qtb:job-error',e=>QTBNotify.push({type:'error',title:'Không thể gửi công việc',message:e.detail?.message||'Vui lòng kiểm tra lại và thử lần nữa.'}));

  function init(){document.documentElement.dataset.productVersion=VERSION;mountCommand();
    const personal=$('.qtb-personal-trigger');
    if(personal)mountUtilityRail().appendChild(personal);
    mountNoticeCenter();draftFields().forEach(el=>{el.addEventListener('input',scheduleDraft);el.addEventListener('change',scheduleDraft)});setTimeout(restoreDraft,180);setTimeout(pollJobs,1600);setInterval(pollJobs,20000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)pollJobs()})}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
