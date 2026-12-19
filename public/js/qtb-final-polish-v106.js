(()=>{'use strict';
const loading=/^(đang tải|đang xử lý|loading|processing|đang kiểm tra|đang chuẩn bị)/i;
const success=/^(xong|hoàn tất|thành công|đã lưu|đã kết nối|done|success)/i;
const failure=/^(lỗi|thất bại|không thể|error|failed|mất kết nối)/i;
function textOf(el){return String(el?.textContent||'').trim()}
function state(el){
  const t=textOf(el); el.classList.remove('qtb-state-loading','qtb-state-error','qtb-state-success');
  if(!t){el.removeAttribute('aria-busy');return}
  if(loading.test(t)){el.classList.add('qtb-state-loading');el.setAttribute('aria-busy','true')}
  else {el.removeAttribute('aria-busy'); if(failure.test(t))el.classList.add('qtb-state-error');else if(success.test(t))el.classList.add('qtb-state-success')}
}
function statusNodes(){return [...document.querySelectorAll('.status,.toast,.a-toast,[id*="Status"],[id*="status"],[data-status]')]}
function navCurrent(){
  const here=(location.pathname.replace(/\/+$/,'')||'/');
  document.querySelectorAll('nav a[href],.nav a[href]').forEach(a=>{try{const u=new URL(a.href,location.href);const p=u.pathname.replace(/\/+$/,'')||'/';if(u.origin===location.origin&&p===here)a.setAttribute('aria-current','page')}catch{}})
}
function externalSafety(){document.querySelectorAll('a[target="_blank"]').forEach(a=>{const rel=new Set((a.getAttribute('rel')||'').split(/\s+/).filter(Boolean));rel.add('noopener');rel.add('noreferrer');a.setAttribute('rel',[...rel].join(' '))})}
function liveRegions(){statusNodes().forEach(el=>{if(!el.hasAttribute('aria-live'))el.setAttribute('aria-live','polite');if(!el.hasAttribute('role'))el.setAttribute('role','status');state(el)})}
function watch(){
  const obs=new MutationObserver(ms=>{const touched=new Set();for(const m of ms){const el=m.target.nodeType===1?m.target:m.target.parentElement;const s=el?.closest?.('.status,.toast,.a-toast,[id*="Status"],[id*="status"],[data-status]');if(s)touched.add(s)}touched.forEach(state)});
  obs.observe(document.body,{subtree:true,childList:true,characterData:true});
}
function init(){document.body.classList.add('qtb-final-polish');navCurrent();externalSafety();liveRegions();watch();document.dispatchEvent(new CustomEvent('qtb:final-polish-ready',{detail:{version:'1.0.6'}}))}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
