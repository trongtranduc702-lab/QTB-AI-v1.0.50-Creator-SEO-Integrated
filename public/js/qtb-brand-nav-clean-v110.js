'use strict';
(()=>{
  const HOME='/?skipIntro=1';
  const path=(location.pathname||'/').toLowerCase();
  const isHome=path==='/'||path.endsWith('/index.html');
  const isMaintenance=path.endsWith('/maintenance.html');

  // Keep the written brand canonical without rewriting user/content text.
  document.querySelectorAll('img[alt]').forEach(img=>{
    if(String(img.alt||'').trim().toUpperCase()==='QTB.AI'){
      img.src='/images/qtb-wordmark-selected.png?v=1.1.1';
      img.dataset.qtbCanonicalWordmark='1';
    }
  });
  document.querySelectorAll('.hero > p,.a-hero p,.oh-hero p').forEach(el=>{
    if(String(el.textContent||'').trim().toUpperCase()==='QTB.AI') el.hidden=true;
  });

  // Make brand links useful and consistent.
  document.querySelectorAll('a.logo[href="#"],a.brand[href="#"],a.qtb-brand[href="#"]').forEach(a=>a.setAttribute('href',HOME));

  if(!isHome&&!isMaintenance){
    const homeAlready=[...document.querySelectorAll('a[href]')].some(a=>{
      const href=a.getAttribute('href')||'';
      const text=(a.textContent||'').trim().toLowerCase();
      return (href==='/'||href==='/?skipIntro=1'||href==='/index.html') && /trang chủ|home/.test(text);
    });
    if(!homeAlready){
      const nav=document.querySelector('header nav,.top nav,.qtb-nav,.nav-links,.studio-nav,.navbar nav');
      const a=document.createElement('a');
      a.href=HOME;a.className='qtb-global-home-link';a.textContent='⌂ Trang chủ';a.setAttribute('aria-label','Về trang chủ QTB.AI');
      if(nav) nav.prepend(a);
      else {a.className='qtb-home-fab';document.body.append(a)}
    }
  }
  if(!path.endsWith('/studio-hub.html')){const nav=document.querySelector('header nav,.top nav,.qtb-nav,.nav-links,.studio-nav,.navbar nav')||document.querySelector('.hero,.oh-hero');if(nav&&!nav.querySelector('a[href="/studio-hub.html"]')){const a=document.createElement('a');a.href='/studio-hub.html';a.className='qtb-global-home-link';a.textContent='Công việc · Coin · Media';nav.append(a)}}
  document.documentElement.dataset.qtbBrandLayer='1.1.1';
  document.dispatchEvent(new CustomEvent('qtb:brand-nav-ready',{detail:{version:'1.1.1'}}));
})();
