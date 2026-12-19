(()=>{
  'use strict';
  const V='2.36.0';
  const $=(s,r=document)=>r.querySelector(s);
  const $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const parse=(v,f)=>{try{const data=JSON.parse(v);return data==null||(Array.isArray(f)&&!Array.isArray(data))?f:data}catch{return f}};
  const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(_){}};
  const load=(k,f)=>{try{return parse(localStorage.getItem(k),f)}catch(_){return f}};
  const KEYS={fav:'qtb:favorites:v236',templates:'qtb:templates:v236',presets:'qtb:presets:v236',recent:'qtb:recent:v236'};
  const path=location.pathname||'/';

  // Recent workflow: local-only navigation history; no private prompt/file content is recorded.
  const pageNames={'/':'Trang chủ','/index.html':'Trang chủ','/tts.html':'Voice / TTS','/vietsub.html':'Vietsub','/video60.html':'Creator Studio','/threads.html':'Threads City','/music.html':'Audio Studio','/download.html':'Tải video','/history.html':'Lịch sử','/settings.html':'Cài đặt','/coin-topup.html':'Nạp Coin'};
  const recentPages=()=>load(KEYS.recent,[]).filter(item=>Object.hasOwn(pageNames,item?.path));
  function rememberPage(){
    if(!pageNames[path])return;
    let list=recentPages().filter(x=>x.path!==path);
    list.unshift({path,label:pageNames[path],at:Date.now()});
    save(KEYS.recent,list.slice(0,6));
  }
  rememberPage();

  // Favorites on model cards.
  function cardId(card,i){return card.dataset.model||card.dataset.id||card.querySelector('.card-title')?.textContent?.trim()||('model-'+i)}
  function applyFavorites(){
    const fav=new Set(load(KEYS.fav,[]));
    $$('.model-card').forEach((card,i)=>{
      const id=cardId(card,i); card.dataset.qtbFavId=id;
      let btn=$('.qtb-fav-toggle',card);
      if(!btn){btn=document.createElement('button');btn.type='button';btn.className='qtb-fav-toggle';btn.setAttribute('aria-label','Ghim công cụ');btn.title='Ghim công cụ';btn.innerHTML='☆';card.appendChild(btn);btn.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const set=new Set(load(KEYS.fav,[]));set.has(id)?set.delete(id):set.add(id);save(KEYS.fav,[...set]);applyFavorites();renderHub()})}
      const on=fav.has(id);card.classList.toggle('is-favorite',on);btn.classList.toggle('is-active',on);btn.innerHTML=on?'★':'☆';btn.setAttribute('aria-pressed',String(on));
    });
    // Favorite cards float to the start of their existing grids without changing sections.
    ['grid-video','grid-image','grid-audio'].forEach(gid=>{const g=document.getElementById(gid);if(!g)return;[...g.children].sort((a,b)=>(fav.has(b.dataset.qtbFavId)?1:0)-(fav.has(a.dataset.qtbFavId)?1:0)).forEach(n=>g.appendChild(n))});
  }

  const defaultTemplates=[
    {id:'short-video',name:'Video ngắn cuốn hút',text:'Tạo nội dung ngắn, mở đầu thu hút trong 3 giây đầu, nhịp nhanh, lời văn tự nhiên và có CTA ngắn.'},
    {id:'clean-voice',name:'Voice tự nhiên',text:'Đọc tự nhiên, rõ ràng, nhấn nhẹ từ khóa, giữ nhịp vừa phải và tránh giọng quảng cáo quá mức.'},
    {id:'vietsub-clean',name:'Vietsub dễ đọc',text:'Phụ đề ngắn gọn, đúng nghĩa, tối đa 2 dòng mỗi cảnh, ưu tiên cách nói tự nhiên bằng tiếng Việt.'}
  ];
  const defaultPresets=[
    {id:'tiktok',name:'TikTok 9:16',values:{ratio:'9:16',aspect:'9:16',duration:'15'}},
    {id:'youtube',name:'YouTube 16:9',values:{ratio:'16:9',aspect:'16:9',duration:'30'}},
    {id:'square',name:'Social 1:1',values:{ratio:'1:1',aspect:'1:1',duration:'15'}}
  ];
  if(!localStorage.getItem(KEYS.templates))save(KEYS.templates,defaultTemplates);
  if(!localStorage.getItem(KEYS.presets))save(KEYS.presets,defaultPresets);

  function textTarget(){return $('textarea:focus,input[type="text"]:focus')||$('textarea:not([disabled])')||$('input[type="text"]:not([disabled])')}
  function applyTemplate(t){const el=textTarget();if(!el){toast('Mở công cụ có ô nội dung trước nhé.');return}el.value=t.text;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));toast('Đã áp template: '+t.name)}
  function applyPreset(p){let count=0;Object.entries(p.values||{}).forEach(([k,v])=>{const candidates=[`#${CSS.escape(k)}`,`[name="${CSS.escape(k)}"]`,`[data-field="${CSS.escape(k)}"]`];for(const s of candidates){const el=$(s);if(el){el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));count++;break}}});toast(count?'Đã áp preset: '+p.name:'Preset đã sẵn sàng; trang này chưa có trường tương ứng.')}
  function toast(msg){if(window.QTBNotify?.push)window.QTBNotify.push({type:'info',title:'QTB.AI',message:msg,dedupe:'v236-'+msg});else{let n=$('.qtb-v236-toast');if(!n){n=document.createElement('div');n.className='qtb-v236-toast';document.body.appendChild(n)}n.textContent=msg;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),1800)}}

  function renderHub(){
    const root=$('.qtb-personal-hub');if(!root)return;
    const fav=load(KEYS.fav,[]), templates=load(KEYS.templates,defaultTemplates), presets=load(KEYS.presets,defaultPresets), recent=recentPages();
    $('.qtb-hub-fav-count',root).textContent=fav.length?`${fav.length} đã ghim`:'Chưa ghim';
    $('.qtb-template-list',root).innerHTML=templates.map(t=>`<button type="button" data-template="${encodeURIComponent(t.id)}"><strong>${escapeHtml(t.name)}</strong><small>${escapeHtml(t.text)}</small></button>`).join('');
    $('.qtb-preset-list',root).innerHTML=presets.map(p=>`<button type="button" data-preset="${encodeURIComponent(p.id)}"><strong>${escapeHtml(p.name)}</strong><small>${Object.values(p.values||{}).map(escapeHtml).join(' · ')}</small></button>`).join('');
    $('.qtb-recent-list',root).innerHTML=recent.length?recent.map(r=>`<a href="${r.path}"><strong>${escapeHtml(r.label)}</strong><small>${new Date(r.at).toLocaleString('vi-VN',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'})}</small></a>`).join(''):'<span class="qtb-hub-empty">Chưa có workflow gần đây.</span>';
    $$('[data-template]',root).forEach(b=>b.onclick=()=>{const t=templates.find(x=>x.id===decodeURIComponent(b.dataset.template));if(t)applyTemplate(t)});
    $$('[data-preset]',root).forEach(b=>b.onclick=()=>{const p=presets.find(x=>x.id===decodeURIComponent(b.dataset.preset));if(p)applyPreset(p)});
  }
  function escapeHtml(v){return String(v??'').replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
  function mountHub(){
    if($('.qtb-personal-hub'))return;
    const root=document.createElement('aside');root.className='qtb-personal-hub';root.hidden=true;root.innerHTML=`<div class="qtb-hub-backdrop"></div><section class="qtb-hub-sheet" role="dialog" aria-modal="true" aria-label="Cá nhân hóa QTB.AI"><header><div><b>Cá nhân hóa</b><small>Template · Preset · Gần đây</small></div><button type="button" class="qtb-hub-close" aria-label="Đóng">×</button></header><div class="qtb-hub-scroll"><div class="qtb-hub-block"><h3>Công cụ yêu thích <span class="qtb-hub-fav-count"></span></h3><p>Nhấn ☆ trên model để ghim; model đã ghim tự lên đầu danh sách.</p></div><div class="qtb-hub-block"><h3>Template nhanh</h3><div class="qtb-template-list"></div></div><div class="qtb-hub-block"><h3>Preset</h3><div class="qtb-preset-list"></div></div><div class="qtb-hub-block"><h3>Gần đây</h3><div class="qtb-recent-list"></div></div><a class="qtb-hub-settings" href="/settings.html#personal-data">Backup / Restore trong Cài đặt →</a></div></section>`;document.body.appendChild(root);
    const close=()=>root.hidden=true;$('.qtb-hub-backdrop',root).onclick=close;$('.qtb-hub-close',root).onclick=close;document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
    const trigger=document.createElement('button');trigger.type='button';trigger.className='qtb-personal-trigger';trigger.innerHTML='<span>✦</span><em>Cá nhân</em>';trigger.setAttribute('aria-label','Cá nhân hóa');trigger.onclick=()=>{renderHub();root.hidden=false};const rail=$('.qtb-utility-rail');if(rail)rail.insertBefore(trigger,$('.qtb-notify-center',rail));else document.body.appendChild(trigger);renderHub();
  }

  // Mobile home quick actions.
  function mountQuickActions(){if(!['/','/index.html'].includes(path)||$('.qtb-v236-quick'))return;const host=document.createElement('section');host.className='qtb-v236-quick';host.setAttribute('aria-label','Thao tác nhanh');host.innerHTML=`<a href="/video60.html"><i>▶</i><span>Tạo video</span></a><a href="/tts.html"><i>◉</i><span>Tạo voice</span></a><a href="/vietsub.html"><i>CC</i><span>Vietsub</span></a><a href="/history.html"><i>↻</i><span>Lịch sử</span></a>`;const target=$('main')||$('.page-home')||document.body;target.insertBefore(host,target.firstChild)}

  // Settings: local backup/restore of non-secret UX preferences only.
  function mountBackup(){if(path!='/settings.html'||$('#qtbBackupData'))return;const shell=$('.qtb-settings-shell');if(!shell)return;const sec=document.createElement('div');sec.className='qtb-settings-section';sec.id='personal-data';sec.innerHTML=`<h2>Sao lưu & khôi phục cá nhân hóa</h2><p>Xuất template, preset, công cụ yêu thích và cài đặt giao diện trên thiết bị này. File backup không chứa mật khẩu, cookie đăng nhập hay token phiên.</p><div class="qtb-v236-backup"><button class="qtb-secondary" id="qtbBackupData" type="button">Xuất backup JSON</button><label class="qtb-secondary qtb-import-label">Nhập backup JSON<input id="qtbRestoreData" type="file" accept="application/json,.json" hidden></label><button class="qtb-secondary" id="qtbResetPersonal" type="button">Xóa cá nhân hóa</button><span id="qtbBackupStatus"></span></div>`;shell.appendChild(sec);
    $('#qtbBackupData').onclick=()=>{const payload={format:'qtb-ai-personal-backup',version:1,createdAt:new Date().toISOString(),data:{settings:load('qtb_settings',{}),favorites:load(KEYS.fav,[]),templates:load(KEYS.templates,defaultTemplates),presets:load(KEYS.presets,defaultPresets)}};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='QTB-AI-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),500);$('#qtbBackupStatus').textContent='Đã xuất backup.'};
    $('#qtbRestoreData').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>1024*1024)throw new Error('File quá lớn');const j=JSON.parse(await f.text());if(j?.format!=='qtb-ai-personal-backup'||j?.version!==1||!j.data)throw new Error('Sai định dạng backup');if(j.data.settings&&typeof j.data.settings==='object')save('qtb_settings',j.data.settings);if(Array.isArray(j.data.favorites))save(KEYS.fav,j.data.favorites.slice(0,100));if(Array.isArray(j.data.templates))save(KEYS.templates,j.data.templates.slice(0,50));if(Array.isArray(j.data.presets))save(KEYS.presets,j.data.presets.slice(0,50));$('#qtbBackupStatus').textContent='Khôi phục xong. Đang tải lại…';setTimeout(()=>location.reload(),700)}catch(err){$('#qtbBackupStatus').textContent='Không thể nhập: '+err.message}finally{e.target.value=''}};
    $('#qtbResetPersonal').onclick=()=>{[KEYS.fav,KEYS.templates,KEYS.presets,KEYS.recent].forEach(k=>localStorage.removeItem(k));$('#qtbBackupStatus').textContent='Đã xóa cá nhân hóa.'};
  }

  function init(){applyFavorites();mountHub();mountQuickActions();mountBackup();document.documentElement.dataset.qtbPersonal=V}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
