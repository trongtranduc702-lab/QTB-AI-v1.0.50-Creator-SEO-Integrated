(() => {
  'use strict';
  const isMobile = () => matchMedia('(max-width: 768px)').matches;
  const route = location.pathname.toLowerCase();
  const items = [
    ['/', '⌂', 'Trang chủ'],
    ['/download.html', '↓', 'Tải video'],
    ['/tts.html', '◖', 'TTS'],
    ['/vietsub.html', 'CC', 'Vietsub'],
    ['/video60.html', '▶', 'Creator']
  ];
  function normalized(path){
    if(path === '/index.html') return '/';
    return path;
  }
  function mountDock(){
    if(!isMobile() || document.querySelector('.qtb-mobile-dock')) return;
    if(/\/(privacy|terms|admin|background)\.html$/.test(route)) return;
    const dock = document.createElement('nav');
    dock.className = 'qtb-mobile-dock';
    dock.setAttribute('aria-label', 'Điều hướng nhanh trên điện thoại');
    const current = normalized(route);
    dock.innerHTML = items.map(([href, icon, label]) => {
      const active = current === href || (href !== '/' && current.endsWith(href));
      return `<a href="${href}"${active ? ' class="active" aria-current="page"' : ''}><span class="dock-ico" aria-hidden="true">${icon}</span><span>${label}</span></a>`;
    }).join('');
    document.body.appendChild(dock);
    document.body.classList.add('qtb-has-mobile-dock');
  }
  function tagRoute(){
    const map = {
      '/download.html':'qtb-page-download','/music.html':'qtb-page-music','/video60.html':'qtb-page-video60',
      '/history.html':'qtb-page-history','/settings.html':'qtb-page-settings','/enhance.html':'qtb-page-enhance'
    };
    const cls = map[route]; if(cls) document.body.classList.add(cls);
  }
  function improveMobileForms(){
    if(!isMobile()) return;
    document.querySelectorAll('input,textarea,select').forEach(el => {
      if(!el.hasAttribute('autocomplete') && /email/i.test(el.type || '')) el.autocomplete = 'email';
      if(el.tagName === 'TEXTAREA') el.setAttribute('enterkeyhint', 'done');
    });
    document.querySelectorAll('video').forEach(v => { v.setAttribute('playsinline',''); v.setAttribute('webkit-playsinline',''); });
  }
  function boot(){ tagRoute(); mountDock(); improveMobileForms(); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true}); else boot();
  let timer; addEventListener('resize', () => { clearTimeout(timer); timer=setTimeout(() => { if(isMobile()) mountDock(); },120); }, {passive:true});
})();
