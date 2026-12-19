/* Group existing tool buttons without replacing their event handlers. */
(() => {
  'use strict';
  const bar=document.querySelector('.qtb-creator-tabs');
  if(!bar)return;
  const menus=Array.from(bar.querySelectorAll('.studio-tool-menu'));
  const sync=()=>{
    bar.querySelectorAll('.qtb-creator-tab').forEach(button=>button.setAttribute('aria-pressed',String(button.classList.contains('active'))));
    menus.forEach(menu=>{
      const active=menu.querySelector('.qtb-creator-tab.active');
      menu.dataset.selected=String(!!active);
      menu.querySelector('summary').textContent=active?active.textContent.trim():menu.dataset.label;
    });
  };
  new MutationObserver(sync).observe(bar,{subtree:true,attributes:true,attributeFilter:['class']});
  bar.addEventListener('toggle',event=>{
    if(event.target.matches('.studio-tool-menu') && event.target.open)menus.forEach(menu=>{if(menu!==event.target)menu.open=false;});
  },true);
  document.addEventListener('click',event=>{
    menus.forEach(menu=>{
      if(!menu.contains(event.target))menu.open=false;
      else if(event.target.closest('.qtb-creator-tab')){menu.open=false;menu.querySelector('summary').focus();}
    });
    sync();
  });
  bar.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    menus.filter(menu=>menu.open).forEach(menu=>{menu.open=false;menu.querySelector('summary').focus();});
  });
  sync();
})();
