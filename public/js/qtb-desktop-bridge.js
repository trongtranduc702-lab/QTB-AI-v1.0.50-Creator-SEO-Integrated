(() => {
  'use strict';
  const desktop = new URLSearchParams(location.search).get('desktop') === '1' || navigator.userAgent.includes('QTBDesktop');
  if (!desktop) return;
  document.documentElement.dataset.qtbDesktop='1';
  const overlay=document.createElement('div');overlay.className='q650-drop-overlay';overlay.innerHTML='<div><b>Thả file vào QTB.AI</b><span>Video → nguồn Creator · Ảnh/video khác → B-roll Asset Engine</span></div>';document.body.appendChild(overlay);
  const badge=document.createElement('div');badge.className='q650-desktop-badge';badge.textContent='QTB.AI DESKTOP · v6.50';document.body.appendChild(badge);
  let depth=0;const show=()=>overlay.classList.add('show'),hide=()=>{depth=0;overlay.classList.remove('show')};
  window.addEventListener('dragenter',e=>{if(!e.dataTransfer?.types?.includes('Files'))return;depth++;show();e.preventDefault()});window.addEventListener('dragover',e=>{if(e.dataTransfer?.types?.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy'}});window.addEventListener('dragleave',()=>{depth=Math.max(0,depth-1);if(!depth)hide()});
  window.addEventListener('drop',e=>{if(!e.dataTransfer?.files?.length)return;e.preventDefault();hide();const files=[...e.dataTransfer.files];const videos=files.filter(f=>f.type.startsWith('video/'));const media=files.filter(f=>f.type.startsWith('image/')||f.type.startsWith('video/'));const target=videos.length===1&&files.length===1?document.getElementById('sourceInput'):document.getElementById('mediaInput');if(!target)return;try{const dt=new DataTransfer();(target.id==='sourceInput'?[videos[0]]:media).filter(Boolean).forEach(f=>dt.items.add(f));target.files=dt.files;target.dispatchEvent(new Event('change',{bubbles:true}));window.dispatchEvent(new CustomEvent('qtb:desktop-drop',{detail:{count:dt.files.length,target:target.id}}))}catch(_){alert('Không gắn file tự động được. Hãy chọn file bằng nút trong Creator.')}});
})();
