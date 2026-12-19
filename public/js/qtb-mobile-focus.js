/* v10.30 Mobile keyboard/Safari hardening. No network calls, recurring timers or forced scrolling. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBMobileFocus=factory().mount({win:window,doc:document})})(typeof window==='undefined'?globalThis:window,()=>{
'use strict';
function editable(el){if(!el||el.disabled||el.readOnly)return false;if(el.isContentEditable)return true;const tag=String(el.tagName||'').toLowerCase();if(tag==='textarea')return true;return tag==='input'&&!['button','submit','reset','checkbox','radio','range','color','file','hidden','image'].includes(String(el.type||'text').toLowerCase())}
function mount({win,doc}){
 let frame=0,lastState={mobile:false,editing:false,keyboardOpen:false,visualHeight:0,keyboardHeight:0};
 const coarse=win.matchMedia('(pointer: coarse)');
 function isEditing(){return editable(doc.activeElement)}
 function refresh(){
  frame=0;
  const vv=win.visualViewport;
  const layoutHeight=Math.max(0,Number(win.innerHeight)||0);
  const visualHeight=vv&&Number.isFinite(vv.height)?Math.max(0,Math.round(vv.height)):layoutHeight;
  const offsetTop=vv&&Number.isFinite(vv.offsetTop)?Math.max(0,Math.round(vv.offsetTop)):0;
  const usableBottom=visualHeight+offsetTop;
  const keyboardHeight=Math.max(0,Math.round(layoutHeight-usableBottom));
  const mobile=win.innerWidth<=700||coarse.matches;
  const editing=isEditing();
  // Require editable focus + meaningful viewport loss, so Safari toolbar resize is not mistaken for a keyboard.
  const threshold=Math.max(96,Math.round(layoutHeight*.12));
  const keyboardOpen=Boolean(mobile&&editing&&keyboardHeight>=threshold);
  doc.body.classList.toggle('qubi-input-active',mobile&&editing);
  doc.body.classList.toggle('qtb-mobile-keyboard-open',keyboardOpen);
  doc.documentElement.style.setProperty('--qubi-view-height',visualHeight+'px');
  doc.documentElement.style.setProperty('--qtb-visual-height',visualHeight+'px');
  doc.documentElement.style.setProperty('--qtb-visual-offset-top',offsetTop+'px');
  doc.documentElement.style.setProperty('--qtb-keyboard-height',keyboardHeight+'px');
  lastState={mobile,editing,keyboardOpen,visualHeight,keyboardHeight};
 }
 function schedule(){if(!frame)frame=win.requestAnimationFrame(refresh)}
 doc.addEventListener('focusin',schedule);doc.addEventListener('focusout',schedule);
 win.addEventListener('resize',schedule,{passive:true});
 win.addEventListener('orientationchange',schedule,{passive:true});
 win.visualViewport?.addEventListener('resize',schedule,{passive:true});
 win.visualViewport?.addEventListener('scroll',schedule,{passive:true});
 coarse.addEventListener?.('change',schedule);
 win.addEventListener('pagehide',()=>{win.cancelAnimationFrame(frame);frame=0});
 win.addEventListener('pageshow',schedule);
 refresh();
 return {isEditing,refresh,getState:()=>({...lastState})};
}
return {editable,mount};
});
