(()=>{'use strict';
const root=document.documentElement;
let netTimer=0,banner=null;
function viewport(){const v=window.visualViewport;const h=Math.max(320,Math.round(v?.height||window.innerHeight||document.documentElement.clientHeight||720));root.style.setProperty('--qtb-vv-height',h+'px')}
function ensureBanner(){if(banner?.isConnected)return banner;banner=document.createElement('div');banner.className='qtb-offline-banner';banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');banner.hidden=true;document.body.appendChild(banner);return banner}
function networkState(restored=false){const el=ensureBanner();clearTimeout(netTimer);if(!navigator.onLine){el.textContent='Mất kết nối mạng — công việc trên máy chủ vẫn tiếp tục nếu đã được gửi.';el.classList.remove('qtb-network-restored');el.hidden=false;return}if(restored){el.textContent='Đã kết nối lại.';el.classList.add('qtb-network-restored');el.hidden=false;netTimer=setTimeout(()=>{el.hidden=true},2200)}else el.hidden=true}
function guardMedia(){document.querySelectorAll('img,video').forEach(el=>{if(el.tagName==='IMG'&&!el.hasAttribute('decoding'))el.decoding='async';if(el.tagName==='IMG'&&!el.hasAttribute('loading')&&!el.closest('[data-eager-media]'))el.loading='lazy';if(el.tagName==='VIDEO'&&!el.hasAttribute('playsinline'))el.setAttribute('playsinline','')})}
function init(){viewport();networkState(false);guardMedia();document.body.classList.add('qtb-production-v1042')}
window.addEventListener('resize',viewport,{passive:true});window.visualViewport?.addEventListener('resize',viewport,{passive:true});window.visualViewport?.addEventListener('scroll',viewport,{passive:true});window.addEventListener('offline',()=>networkState(false));window.addEventListener('online',()=>networkState(true));
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
