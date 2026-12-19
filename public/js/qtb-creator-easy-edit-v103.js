(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const host = () => $('qtbEditorPro');
  let decorating = false;
  let saveTimer = 0;
  let lastSavedAt = 0;
  let observer;

  function markSaved(text='Đã tự lưu'){
    lastSavedAt=Date.now();
    const el=document.querySelector('#qtbEditorPro .v103-save-state');
    if(el)el.textContent=text;
  }
  function autosave(reason='easy-edit'){
    clearTimeout(saveTimer);
    saveTimer=setTimeout(()=>{
      try{ window.QTBCreatorUnified?.commit?.(reason); markSaved('Đã tự lưu'); }
      catch(_){ const el=document.querySelector('#qtbEditorPro .v103-save-state'); if(el)el.textContent='Chưa lưu'; }
    },380);
  }
  function openInspector(){host()?.classList.add('easy-inspector-open')}
  function closeInspector(){host()?.classList.remove('easy-inspector-open')}
  function selectThen(index,action){
    window.QTBCreatorUnified?.setSelectedScene?.(index);
    setTimeout(action,30);
  }
  function actionOnScene(index,action){
    if(action==='text')return selectThen(index,()=>{openInspector();const el=$('v1000Caption');el?.focus();el?.select?.()});
    if(action==='media')return selectThen(index,()=>{openInspector();$('v1000Broll')?.focus()});
    if(action==='duplicate')return selectThen(index,()=>$('v1000TimelineDuplicate')?.click());
    if(action==='delete')return selectThen(index,()=>{if(confirm(`Xóa cảnh ${index+1}?`))$('v1000TimelineDelete')?.click()});
  }
  function decorateScenes(nav){
    [...nav.querySelectorAll('[data-v1000-scene]')].forEach((btn,index)=>{
      if(btn.querySelector('.v103-scene-tools'))return;
      const tools=document.createElement('span');tools.className='v103-scene-tools';tools.innerHTML='<i data-easy="text">Sửa chữ</i><i data-easy="media">Đổi media</i><i data-easy="duplicate">Nhân bản</i><i data-easy="delete">Xóa</i>';
      tools.addEventListener('click',e=>{const action=e.target?.dataset?.easy;if(!action)return;e.preventDefault();e.stopPropagation();actionOnScene(index,action)});
      btn.appendChild(tools);
    });
  }
  function installInlineCaption(){
    const caption=$('v1000LiveCaption'); if(!caption||caption.dataset.easyInline==='1')return;
    caption.dataset.easyInline='1';caption.contentEditable='true';caption.spellcheck=true;caption.title='Bấm vào chữ để sửa trực tiếp';
    caption.addEventListener('pointerdown',e=>{if(caption.matches(':focus'))e.stopPropagation()});
    caption.addEventListener('focus',()=>{caption.dataset.before=caption.textContent||''});
    caption.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();caption.blur()}if(e.key==='Escape'){caption.textContent=caption.dataset.before||'';caption.blur()}});
    caption.addEventListener('input',()=>{const input=$('v1000Caption');if(input)input.value=caption.textContent||''});
    caption.addEventListener('blur',()=>{const input=$('v1000Caption');if(!input)return;input.value=(caption.textContent||'').trim();input.dispatchEvent(new Event('change',{bubbles:true}));autosave('easy-inline-caption')});
  }
  function decorate(){
    if(decorating)return;const h=host(),editor=h?.querySelector('.v1000-editor'),grid=h?.querySelector('.v1000-editor-grid'),nav=h?.querySelector('.v1000-scene-nav');if(!h||!editor||!grid||!nav)return;
    decorating=true;
    try{
      h.classList.add('easy-edit-ready');
      let sceneWrap=grid.querySelector(':scope > .v1000-easy-scenes');
      if(!sceneWrap){sceneWrap=document.createElement('aside');sceneWrap.className='v1000-easy-scenes';sceneWrap.innerHTML='<div class="v1000-easy-scenes-head"><b>Cảnh</b><span>Chọn để sửa</span></div>';sceneWrap.appendChild(nav);grid.insertBefore(sceneWrap,grid.firstChild)}
      decorateScenes(nav);
      let stack=grid.querySelector(':scope > .v103-inspector-stack');
      if(!stack){const panels=[...grid.children].filter(x=>x.classList?.contains('v1000-panel'));if(panels.length>=3){stack=document.createElement('div');stack.className='v103-inspector-stack';grid.appendChild(stack);stack.appendChild(panels[1]);stack.appendChild(panels[2])}}
      const toolbar=h.querySelector('.v1000-editor-toolbar');
      if(toolbar&&!toolbar.querySelector('.v103-mobile-edit')){const b=document.createElement('button');b.type='button';b.className='v60-btn v103-mobile-edit';b.textContent='✎ Chỉnh cảnh';b.onclick=()=>h.classList.toggle('easy-inspector-open');toolbar.appendChild(b)}
      const previewPanel=grid.querySelector(':scope > .v1000-panel');
      if(previewPanel&&!previewPanel.querySelector('.v103-easy-hint')){const hint=document.createElement('div');hint.className='v103-easy-hint';hint.innerHTML='<b>Easy Edit</b><span>Bấm chữ để sửa · kéo chữ/media trực tiếp · chọn cảnh bên trái.</span><span class="v103-save-state">Tự lưu bật</span>';previewPanel.appendChild(hint)}
      installInlineCaption();
      const save=$('v1000Save');if(save&&!save.dataset.easySave){save.dataset.easySave='1';save.addEventListener('click',()=>setTimeout(()=>markSaved('Đã lưu ngay'),0))}
    } finally {decorating=false}
  }
  function install(){
    const h=host();if(!h)return setTimeout(install,100);
    observer=new MutationObserver(()=>requestAnimationFrame(decorate));observer.observe(h,{childList:true,subtree:true});
    document.addEventListener('pointerdown',e=>{if(!host()?.classList.contains('easy-inspector-open'))return;if(e.target.closest?.('.v103-inspector-stack,.v103-mobile-edit'))return;closeInspector()});
    window.addEventListener('resize',()=>{if(innerWidth>680)closeInspector()});
    window.addEventListener('qtb:creator-core-ready',()=>setTimeout(decorate,0));
    decorate();
    window.QTBCreatorEasyEditV103={decorate,openInspector,closeInspector,autosave,get lastSavedAt(){return lastSavedAt}};
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();
