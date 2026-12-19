(()=>{
  'use strict';
  const d=document;
  const progress=d.createElement('div'); progress.className='qtb-page-progress'; d.body.appendChild(progress);
  requestAnimationFrame(()=>{progress.style.width='72%'; setTimeout(()=>{progress.style.width='100%';progress.style.opacity='0'},260)});

  const stack=d.createElement('div'); stack.className='qtb-toast-stack'; stack.setAttribute('aria-live','polite'); d.body.appendChild(stack);
  window.qtbToast=(title,message='',type='info')=>{
    const el=d.createElement('div'); el.className=`qtb-toast ${type}`;
    const icon=type==='success'?'✓':type==='error'?'!':'•';
    el.innerHTML=`<div class="qtb-toast-icon">${icon}</div><div><strong>${escapeHtml(title)}</strong>${message?`<p>${escapeHtml(message)}</p>`:''}</div><button aria-label="Đóng">×</button>`;
    el.querySelector('button').onclick=()=>el.remove(); stack.appendChild(el); setTimeout(()=>{if(el.isConnected)el.remove()},4200);
  };
  function escapeHtml(s){return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}

  // Accessible loading state for form submissions without changing app logic.
  d.addEventListener('submit',e=>{
    const btn=e.submitter; if(!btn||btn.dataset.qtbNoLoading==='1')return;
    btn.classList.add('qtb-is-loading'); btn.setAttribute('aria-busy','true');
    setTimeout(()=>{btn.classList.remove('qtb-is-loading');btn.removeAttribute('aria-busy')},8000);
  },true);
  // Home quick/recent utility panel and visit tracking removed in v3.22.

  // Add gentle skeleton while media metadata loads, no effect after loaded/error.
  d.querySelectorAll('img,video').forEach(el=>{
    if((el.tagName==='IMG'&&el.complete)||(el.tagName==='VIDEO'&&el.readyState>=2))return;
    el.classList.add('qtb-skeleton'); const done=()=>el.classList.remove('qtb-skeleton'); el.addEventListener('load',done,{once:true});el.addEventListener('loadeddata',done,{once:true});el.addEventListener('error',done,{once:true});
  });
})();
