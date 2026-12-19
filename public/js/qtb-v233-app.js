(()=>{
  const VERSION='2.33.0';
  function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function fmtBytes(n){n=Number(n)||0;if(n<1024)return n+' B';if(n<1048576)return (n/1024).toFixed(1)+' KB';if(n<1073741824)return (n/1048576).toFixed(1)+' MB';return (n/1073741824).toFixed(1)+' GB';}
  function enhanceFiles(){
    document.querySelectorAll('input[type=file]').forEach((input)=>{
      if(input.dataset.v233File==='1')return; input.dataset.v233File='1';
      const host=input.closest('label,.motion-drop,.music-source-choice,.qtb-file-button')||input.parentElement;
      let out=document.createElement('div');out.className='qtb-file-feedback';out.setAttribute('aria-live','polite');
      if(host && host.parentNode) host.parentNode.insertBefore(out,host.nextSibling); else input.insertAdjacentElement('afterend',out);
      const paint=()=>{const fs=[...(input.files||[])];out.innerHTML=fs.length?`<span>${esc(fs.length===1?fs[0].name:`${fs.length} tệp`)} · ${esc(fmtBytes(fs.reduce((a,f)=>a+f.size,0)))}</span><button type="button" aria-label="Bỏ tệp đã chọn">Bỏ</button>`:'';const b=out.querySelector('button');if(b)b.onclick=()=>{input.value='';out.innerHTML='';input.dispatchEvent(new Event('change',{bubbles:true}));};};
      input.addEventListener('change',paint);
      if(host){['dragenter','dragover'].forEach(ev=>host.addEventListener(ev,e=>{e.preventDefault();host.classList.add('qtb-upload-active')}));['dragleave','drop'].forEach(ev=>host.addEventListener(ev,()=>host.classList.remove('qtb-upload-active')));host.addEventListener('drop',e=>{e.preventDefault();const dt=e.dataTransfer;if(!dt?.files?.length)return;try{input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));}catch(_){}});}
    });
  }
  function onboarding(){
    if(document.querySelector('script[src*="qtb-qubi-guide.js"]'))return;
    if(!document.body.classList.contains('qtb-page-home'))return;
    if(localStorage.getItem('qtb_onboarding_v233')==='done')return;
    const intro=document.getElementById('introOverlay');
    const root=document.createElement('div');root.className='qtb-onboard';root.hidden=true;root.innerHTML=`<div class="qtb-onboard-panel"><div class="qtb-onboard-brand"><img src="/images/qtb-monogram-selected.png?v=2.31.0" alt=""><strong>QTB.AI</strong></div><div class="qtb-onboard-step is-active"><small>01 · Bắt đầu</small><h2>Mọi công cụ ở một chỗ.</h2><p>Chọn Video, Voice, Vietsub hoặc Studio. Trên điện thoại, thanh điều hướng dưới giúp bạn thao tác bằng một tay.</p></div><div class="qtb-onboard-step"><small>02 · Tạo nội dung</small><h2>Chọn tệp, chỉnh nhanh, tạo.</h2><p>QTB.AI sẽ hiển thị tên và dung lượng tệp ngay sau khi chọn để bạn luôn biết mình đang dùng đúng file.</p></div><div class="qtb-onboard-step"><small>03 · Theo dõi</small><h2>Công việc không bị thất lạc.</h2><p>Mở Lịch sử để xem trạng thái, tiến độ và tải kết quả. Trong Cài đặt bạn có thể kiểm tra các phiên đăng nhập.</p></div><div class="qtb-onboard-actions"><button class="qtb-onboard-skip" type="button">Bỏ qua</button><div class="qtb-onboard-dots"><i class="is-active"></i><i></i><i></i></div><button class="qtb-onboard-next" type="button">Tiếp tục</button></div></div>`;
    document.body.appendChild(root);let step=0;const steps=[...root.querySelectorAll('.qtb-onboard-step')],dots=[...root.querySelectorAll('.qtb-onboard-dots i')],next=root.querySelector('.qtb-onboard-next');
    const close=()=>{localStorage.setItem('qtb_onboarding_v233','done');root.remove();};root.querySelector('.qtb-onboard-skip').onclick=close;next.onclick=()=>{if(step>=steps.length-1)return close();step++;steps.forEach((x,i)=>x.classList.toggle('is-active',i===step));dots.forEach((x,i)=>x.classList.toggle('is-active',i===step));next.textContent=step===steps.length-1?'Vào QTB.AI':'Tiếp tục';};
    const show=()=>{root.hidden=false};
    if(intro && !intro.classList.contains('hide')){const mo=new MutationObserver(()=>{if(intro.classList.contains('hide')){mo.disconnect();setTimeout(show,350)}});mo.observe(intro,{attributes:true,attributeFilter:['class']});setTimeout(()=>{if(intro.classList.contains('hide'))show()},1500);} else setTimeout(show,600);
  }
  function sessions(){
    const mount=document.getElementById('qtbSessionList');if(!mount)return;
    const status=document.getElementById('qtbSessionStatus');const btn=document.getElementById('qtbLogoutOthers');
    async function load(){try{const r=await fetch('/auth/sessions');const d=await r.json();if(!r.ok||!d.loggedIn){mount.innerHTML='<p style="color:var(--v233-muted);font-size:13px">Đăng nhập để xem phiên hoạt động.</p>';if(btn)btn.disabled=true;return;}const list=d.sessions||[];mount.innerHTML=list.map(s=>`<div class="qtb-session-row"><div><strong>${esc(s.device||'Thiết bị')}</strong><span>${esc(s.browser||'Trình duyệt')} · ${esc(s.lastActiveLabel||'Vừa hoạt động')}</span></div><div style="text-align:right">${s.current?'<span class="qtb-session-current">Thiết bị này</span>':'<span>Phiên khác</span>'}</div></div>`).join('')||'<p>Không có phiên nào.</p>';if(btn)btn.disabled=list.filter(x=>!x.current).length===0;}catch(_){mount.innerHTML='<p style="color:var(--v233-muted);font-size:13px">Không tải được danh sách phiên.</p>';}}
    if(btn)btn.onclick=async()=>{btn.disabled=true;if(status)status.textContent='Đang đăng xuất các thiết bị khác…';try{const r=await fetch('/auth/sessions/logout-others',{method:'POST'});const d=await r.json();if(status)status.textContent=d.success?'Đã đăng xuất các thiết bị khác.':(d.error||'Không thực hiện được.');}catch(_){if(status)status.textContent='Không thực hiện được.';}await load();};load();
  }
  document.documentElement.dataset.appVersion=VERSION;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{enhanceFiles();onboarding();sessions();});else{enhanceFiles();onboarding();sessions();}
})();
