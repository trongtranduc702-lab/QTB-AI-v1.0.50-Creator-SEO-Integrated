  /* Qubi v1.0.2: stable free-roaming assistant + guided-tour movement.
 * Vanilla sprite mascot, persisted XY position, direct drag, autonomous move-to-target, job reactions.
 */
(function () {
  'use strict';
  function makeRoot(){
    if(!document.body||!document.createElement)return null;
    const root=document.createElement('aside');
    root.setAttribute('data-qubi','');root.setAttribute('aria-label','Linh vật Qubi');
    root.innerHTML='<div class="qubi-body" id="qubi-body"><button class="qubi-character" type="button" aria-label="Kéo Qubi đi khắp màn hình hoặc chạm để tương tác"><span class="qubi-layer qubi-direction" aria-hidden="true"></span><span class="qubi-layer qubi-reaction" aria-hidden="true"></span></button><p class="qubi-caption">Qubi · Kéo đi khắp màn hình</p></div><button class="qubi-brand-fallback" type="button" aria-label="Hiện lại Qubi" title="Hiện lại Qubi"><img src="/images/qtb-logo.png?v=1.1.1" alt="" aria-hidden="true"></button><button class="qubi-toggle" type="button" aria-expanded="true" aria-controls="qubi-body" aria-label="Ẩn Qubi">×</button>';
    document.body.appendChild(root);return root;
  }
  function boot(){
    const root=document.querySelector('[data-qubi]')||makeRoot();
    if(!root)return;
    document.body?.classList?.add('qtb-qubi-global');
    const button=root.querySelector('.qubi-character');
    const directionLayer=root.querySelector('.qubi-direction');
    const reactionLayer=root.querySelector('.qubi-reaction');
    const body=root.querySelector('.qubi-body');
    const toggle=root.querySelector('.qubi-toggle');
    let brandFallback=root.querySelector('.qubi-brand-fallback');
    if(!brandFallback){brandFallback=document.createElement('button');brandFallback.type='button';brandFallback.className='qubi-brand-fallback';brandFallback.setAttribute('aria-label','Hiện lại Qubi');brandFallback.title='Hiện lại Qubi';brandFallback.innerHTML='<img src="/images/qtb-logo.png?v=1.1.1" alt="" aria-hidden="true">';root.appendChild(brandFallback)}
    const caption=root.querySelector('.qubi-caption');
    if(!button||!directionLayer||!reactionLayer||!body||!toggle||!brandFallback||!caption)return;
    const dragHandle=null; // v1.0.1: no extra movement controls; drag the mascot itself.
    const fine=matchMedia('(hover: hover) and (pointer: fine)');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const storeKey='qtb-qubi-hidden-v1',posKey='qtb-qubi-pos-v2',legacyYKey='qtb-qubi-dock-y-v1';
    let hidden=false,visible=false,loaded=false,direction=4,sector=-1;
    let reaction=null,timer=0,frame=0,point=null,animation=null;
    let boops=0,lastBoop=0,jobState='idle',pos={x:.90,y:.66},userPos={x:.90,y:.66};
    let dragging=false,pendingDrag=false,dragPointer=null,dragOrigin=null,suppressClickUntil=0,guideTarget=null,guideActive=false,travelTimer=0;
    try{
      hidden=localStorage.getItem(storeKey)==='1';
      const saved=JSON.parse(localStorage.getItem(posKey)||'null');
      if(saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y)){pos={x:Math.max(.06,Math.min(.94,saved.x)),y:Math.max(.10,Math.min(.90,saved.y))};userPos={...pos}}
      else {const rawY=localStorage.getItem(legacyYKey),oldY=Number(rawY);if(rawY!==null&&rawY!==undefined&&Number.isFinite(oldY)){pos.y=Math.max(.10,Math.min(.90,oldY));userPos={...pos}}}
    }catch(_){}
    const cells=[5,8,7,6,3,0,1,2],sectorSize=Math.PI/4;
    const cell=(layer,index)=>{layer.style.backgroundPosition=`${index%3*50}% ${Math.floor(index/3)*50}%`};
    const active=()=>!hidden&&visible&&!document.hidden&&!document.getElementById('introOverlay');
    function viewport(){const v=window.visualViewport;return {w:Math.max(280,v?.width||window.innerWidth||document.documentElement?.clientWidth||390),h:Math.max(320,v?.height||window.innerHeight||document.documentElement?.clientHeight||720),ox:v?.offsetLeft||0,oy:v?.offsetTop||0}}
    function clampRatios(next){return {x:Math.max(.055,Math.min(.945,Number(next.x)||.5)),y:Math.max(.09,Math.min(.91,Number(next.y)||.5))}}
    function currentPx(p=pos){const v=viewport(),box=(hidden?brandFallback:button).getBoundingClientRect(),mx=Math.min(v.w/2,(box.width||(hidden?64:84))/2+12),my=Math.min(v.h/2,(box.height||(hidden?64:84))/2+16);return {x:v.ox+Math.max(mx,Math.min(v.w-mx,v.w*p.x)),y:v.oy+Math.max(my,Math.min(v.h-my,v.h*p.y))}}
    function applyPosition(p=pos,animate=false){pos=clampRatios(p);const px=currentPx(pos);root.classList?.toggle?.('is-travelling',!!animate&&!reduced.matches);root.style.left=Math.round(px.x)+'px';root.style.top=Math.round(px.y)+'px';if(animate&&!reduced.matches){clearTimeout(travelTimer);travelTimer=setTimeout(()=>root.classList?.remove?.('is-travelling'),620)}else root.classList?.remove?.('is-travelling')}
    function persistUserPosition(){userPos={...pos};try{localStorage.setItem(posKey,JSON.stringify(userPos))}catch(_){}try{window.dispatchEvent(new CustomEvent('qtb:qubi-user-move',{detail:{...userPos}}))}catch(_){}}
    function ratioFromClient(x,y){const v=viewport();return clampRatios({x:(x-v.ox)/v.w,y:(y-v.oy)/v.h})}
    function load(){if(loaded||hidden)return;loaded=true;directionLayer.style.backgroundImage='url(/images/qubi/directions-v128.png?v=1.0.28)';reactionLayer.style.backgroundImage='url(/images/qubi/reactions-v128.png?v=1.0.28)'}
    function render(){cell(directionLayer,direction);cell(reactionLayer,reaction===null?0:reaction);directionLayer.style.opacity=reaction===null?'1':'0';reactionLayer.style.opacity=reaction===null?'0':'1'}
    function resting(){reaction=jobState==='done'?2:jobState==='failed'?3:null;render()}
    function halt(){clearTimeout(timer);timer=0;cancelAnimationFrame(frame);frame=0;animation?.cancel();animation=null;point=null;sector=-1;direction=4;resting()}
    function updateVisibility(){body.hidden=hidden;brandFallback.hidden=!hidden;root.classList?.toggle?.('is-hidden',hidden);toggle.textContent='×';toggle.title='Ẩn Qubi';toggle.setAttribute('aria-label','Ẩn Qubi');toggle.setAttribute('aria-expanded',String(!hidden));if(hidden)halt();else if(visible)load()}
    function aim(force=false){frame=0;if(!active()||dragging)return;const targetPoint=guideTarget?(()=>{const r=guideTarget.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})():point;if(!targetPoint)return;if(!force&&!guideTarget&&(!fine.matches||reduced.matches))return;const box=button.getBoundingClientRect();const dx=targetPoint.x-box.left-box.width/2,dy=targetPoint.y-box.top-box.height/2;if(Math.hypot(dx,dy)<52){sector=-1;direction=4;render();return}const angle=Math.atan2(dy,dx),delta=Math.atan2(Math.sin(angle-sector*sectorSize),Math.cos(angle-sector*sectorSize));if(sector!==-1&&Math.abs(delta)<sectorSize/2+.12)return;sector=(Math.round(angle/sectorSize)+8)%8;direction=cells[sector];render()}
    function queueAim(force=false){if(!frame&&active()&&!dragging)frame=requestAnimationFrame(()=>aim(force))}
    window.addEventListener('pointermove',event=>{if(!active()||dragging||guideTarget||!fine.matches||reduced.matches)return;point={x:event.clientX,y:event.clientY};queueAim()},{passive:true});
    window.addEventListener('scroll',()=>{if(guideTarget)queueAim(true);else queueAim()},{passive:true});
    const editable=el=>{if(!el||el.disabled||el.readOnly)return false;if(el.isContentEditable)return true;const tag=String(el.tagName||'').toLowerCase();if(tag==='textarea')return true;return tag==='input'&&!['button','submit','reset','checkbox','radio','range','color','file','hidden','image'].includes(String(el.type||'text').toLowerCase())};
    const inputGate=()=>root.classList?.toggle?.('is-input-active',(window.innerWidth||999)<=700&&editable(document.activeElement));
    document.addEventListener?.('focusin',inputGate);document.addEventListener?.('focusout',()=>setTimeout(inputGate,0));
    let viewportFrame=0,viewportSettle=0;
    function onViewportChange(){
      if(!viewportFrame&&window.requestAnimationFrame)viewportFrame=window.requestAnimationFrame(()=>{viewportFrame=0;applyPosition(pos,false);inputGate();queueAim(!!guideTarget)});
      clearTimeout(viewportSettle);viewportSettle=setTimeout(()=>{if(!dragging&&!guideActive)queueAvoid()},140);
    }
    window.addEventListener('resize',onViewportChange,{passive:true});window.visualViewport?.addEventListener?.('resize',onViewportChange,{passive:true});window.visualViewport?.addEventListener?.('scroll',onViewportChange,{passive:true});
    let avoidFrame=0,lastAvoidPx=null;
    function avoidContent(){avoidFrame=0;if(!window.QTBQubiPlacement||dragging||guideActive||document.hidden)return;
      const v=viewport(),obstacles=[];
      for(const el of document.querySelectorAll('button,input,textarea,select,video,dialog[open],[role="dialog"],.qubi-job-toast,.qubi-guide,.qtb-command,.hero h1,.hero-sub,.studio-hero h1,.studio-hero p,.v60-hero h1,.v60-hero p,.article-hero h1,.article-hero p,.article-step h2,.article-step p,.article-label,.article-control>span,.tc-heading h1,.tc-heading p,.tc-section h2,.tc-section>p,.tc-work,.tc-section-title,.tc-scene>summary')){
        if(root.contains(el)||el.hidden||el.closest('[hidden],[inert]'))continue;
        const r=el.getBoundingClientRect();if(r.width<=0||r.height<=0||r.right<v.ox||r.left>v.ox+v.w||r.bottom<v.oy||r.top>v.oy+v.h)continue;
        obstacles.push(r);if(obstacles.length>=200)break;
      }
      const movingTarget=hidden?brandFallback:button;
      const picked=window.QTBQubiPlacement.choose({width:v.w,height:v.h,ox:v.ox,oy:v.oy,size:movingTarget.getBoundingClientRect().width||(hidden?52:84),current:currentPx(),obstacles});
      root.classList?.toggle?.('is-shelved',picked.blocked);root.classList?.remove?.('is-obstructed');
      toggle.textContent='×';toggle.setAttribute('aria-label','Ẩn Qubi');
      const prev=lastAvoidPx||currentPx(),dist=Math.hypot(picked.x-prev.x,picked.y-prev.y);lastAvoidPx={x:picked.x,y:picked.y};
      // Ignore tiny layout oscillations; move only when placement meaningfully changes.
      if(picked.moved||dist>16)applyPosition(ratioFromClient(picked.x,picked.y),!reduced.matches);
    }
    function queueAvoid(){if(!avoidFrame&&window.requestAnimationFrame)avoidFrame=window.requestAnimationFrame(avoidContent)}
    window.addEventListener('scroll',queueAvoid,{passive:true});window.addEventListener('resize',queueAvoid,{passive:true});
    window.visualViewport?.addEventListener?.('resize',queueAvoid,{passive:true});window.visualViewport?.addEventListener?.('scroll',queueAvoid,{passive:true});
    document.addEventListener?.('focusin',queueAvoid);document.addEventListener?.('play',queueAvoid,true);
    window.addEventListener('qtb:layout-change',queueAvoid);
    if(typeof MutationObserver!=='undefined'&&document.body){let obs=new MutationObserver(records=>{if(records.some(r=>!root.contains(r.target)))queueAvoid()});obs.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','open','class']});window.addEventListener('pagehide',()=>obs.disconnect(),{once:true})}
    queueAvoid();
    function emitTap(){try{window.dispatchEvent(new CustomEvent('qtb:qubi-tap',{detail:{...pos}}))}catch(_){}}
    button.addEventListener('click',()=>{if(Date.now()<suppressClickUntil||!active()||dragging)return;load();clearTimeout(timer);animation?.cancel();const now=Date.now();boops=now-lastBoop<1600?boops+1:1;lastBoop=now;reaction=boops>=4?7:0;render();if(boops>=4){boops=0;timer=setTimeout(resting,1100)}else timer=setTimeout(()=>{reaction=[1,2,8][(boops-1)%3];render();timer=setTimeout(resting,440)},120);if(!reduced.matches&&button.animate)animation=button.animate([{transform:'scale(1,1)'},{transform:'scale(1.08,.9)',offset:.18},{transform:'scale(.97,1.05)',offset:.45},{transform:'scale(1,1)'}],{duration:420,easing:'ease-out'});emitTap()});
    function setHidden(next){hidden=!!next;try{localStorage.setItem(storeKey,hidden?'1':'0')}catch(_){}updateVisibility();try{window.dispatchEvent(new CustomEvent('qtb:qubi-visibility',{detail:{hidden}}))}catch(_){}return hidden}
    toggle.addEventListener('click',()=>setHidden(!hidden));
    brandFallback.addEventListener('click',()=>{if(Date.now()<suppressClickUntil)return;setHidden(false)});
    button.addEventListener('keydown',e=>{const delta={ArrowLeft:[-.06,0],ArrowRight:[.06,0],ArrowUp:[0,-.06],ArrowDown:[0,.06]}[e.key];if(!delta)return;e.preventDefault();setGuideActive(false);moveTo({x:pos.x+delta[0],y:pos.y+delta[1]},{persist:true,duration:160})});
    function beginPointerDrag(e,immediate){if((hidden&&e.currentTarget!==brandFallback)||e.button>0)return;pendingDrag=true;dragging=!!immediate;dragPointer=e.pointerId??null;dragOrigin={x:e.clientX,y:e.clientY,start:{...pos}};if(dragging){root.classList?.add?.('is-dragging');e.preventDefault?.()}try{e.currentTarget?.setPointerCapture?.(e.pointerId)}catch(_){}}
    function pointerMove(e){if(!pendingDrag||(dragPointer!==null&&e.pointerId!==dragPointer)||!dragOrigin)return;const dist=Math.hypot(e.clientX-dragOrigin.x,e.clientY-dragOrigin.y),threshold=e.pointerType==='touch'?3:5;if(!dragging&&dist<threshold)return;if(!dragging){dragging=true;root.classList?.add?.('is-dragging');guideTarget=null;point=null}e.preventDefault?.();pos=ratioFromClient(e.clientX,e.clientY);applyPosition(pos,false);try{window.dispatchEvent(new CustomEvent('qtb:qubi-move',{detail:{source:'user',...pos}}))}catch(_){}}
    function pointerEnd(e){if(!pendingDrag||(dragPointer!==null&&e.pointerId!==dragPointer))return;const wasDragging=dragging;pendingDrag=false;dragging=false;dragPointer=null;dragOrigin=null;root.classList?.remove?.('is-dragging');if(wasDragging){suppressClickUntil=Date.now()+320;persistUserPosition();queueAim(!!guideTarget)}try{window.dispatchEvent(new CustomEvent('qtb:qubi-move',{detail:{source:'user-end',...pos}}))}catch(_){}}
    dragHandle?.addEventListener('pointerdown',e=>beginPointerDrag(e,true));button.addEventListener('pointerdown',e=>beginPointerDrag(e,false));brandFallback.addEventListener('pointerdown',e=>beginPointerDrag(e,false));
    window.addEventListener('pointermove',pointerMove,{passive:false,capture:true});window.addEventListener('pointerup',pointerEnd,{passive:true,capture:true});window.addEventListener('pointercancel',pointerEnd,{passive:true,capture:true});
    window.addEventListener('storage',event=>{if(event.key===storeKey){hidden=event.newValue==='1';updateVisibility()}else if(event.key===posKey){try{const n=JSON.parse(event.newValue||'null');if(n&&Number.isFinite(n.x)&&Number.isFinite(n.y)){userPos=clampRatios(n);if(!guideActive){pos={...userPos};applyPosition(pos,false)}}}catch(_){}}});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)halt();else{applyPosition(pos,false);queueAvoid()}});reduced.addEventListener?.('change',()=>{root.classList?.remove?.('is-travelling');queueAim(!!guideTarget)});fine.addEventListener?.('change',halt);window.addEventListener('pagehide',()=>{clearTimeout(viewportSettle);halt()});
    window.addEventListener('qtb:job-state',event=>{const next=event.detail?.status;if(!['idle','uploading','queued','running','offline','reconnecting','unavailable','cancelled','done','failed'].includes(next)||next===jobState)return;jobState=next;clearTimeout(timer);caption.textContent=({uploading:'Đang tải video lên',offline:'Mất mạng · Qubi sẽ kiểm tra lại',reconnecting:'Đang kết nối lại',unavailable:'Chưa truy cập được job',cancelled:'Job đã hủy',idle:'Qubi · Kéo đi khắp màn hình',queued:'Job đang chờ',running:'Job đang xử lý',done:'Job đã hoàn tất',failed:'Job gặp lỗi'})[next];resting()});
    function moveTo(next,{persist=false,duration=520}={}){const p=clampRatios(next);pos={...p};applyPosition(pos,duration>0);if(persist)persistUserPosition();try{window.dispatchEvent(new CustomEvent('qtb:qubi-move',{detail:{source:'auto',...pos}}))}catch(_){}return new Promise(resolve=>setTimeout(resolve,reduced.matches?20:Math.max(80,Math.min(700,duration))))}
    function moveNear(el,{duration=520}={}){if(!el?.getBoundingClientRect)return Promise.resolve();const r=el.getBoundingClientRect(),v=viewport(),cx=r.left+r.width/2,cy=r.top+r.height/2;const gap=Math.max(78,Math.min(118,(root.getBoundingClientRect?.().width||104)*.92));let x=cx,y=cy;const room={right:v.ox+v.w-r.right,left:r.left-v.ox,bottom:v.oy+v.h-r.bottom,top:r.top-v.oy};const best=Object.entries(room).sort((a,b)=>b[1]-a[1])[0]?.[0]||'right';if(best==='right'){x=r.right+gap;y=cy}else if(best==='left'){x=r.left-gap;y=cy}else if(best==='bottom'){x=cx;y=r.bottom+gap}else{x=cx;y=r.top-gap}const p=ratioFromClient(x,y);guideTarget=el;guideActive=true;return moveTo(p,{persist:false,duration}).then(()=>{queueAim(true);return p})}
    function lookAt(el){guideTarget=el||null;if(guideTarget){guideActive=true;queueAim(true)}else queueAim()}
    function setGuideActive(on,{restore=false}={}){guideActive=!!on;if(on)root.classList?.remove?.('is-obstructed');else queueAvoid();root.classList?.toggle?.('is-guiding',guideActive);if(!guideActive){guideTarget=null;point=null;sector=-1;if(restore){pos={...userPos};moveTo(pos,{persist:false,duration:420})}else{direction=4;render()}}}
    function restoreUserPosition(){setGuideActive(false);pos={...userPos};return moveTo(pos,{persist:false,duration:420})}
    window.QTBQubi={moveTo,moveNear,lookAt,setGuideActive,restoreUserPosition,hide:()=>setHidden(true),show:()=>setHidden(false),toggle:()=>setHidden(!hidden),isHidden:()=>hidden,getPosition:()=>({...pos}),getUserPosition:()=>({...userPos}),setUserPosition:p=>moveTo(p,{persist:true,duration:240}),root};
    applyPosition(pos,false);updateVisibility();render();
    if('IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)load();else halt()},{rootMargin:'120px'});observer.observe(root)}else{visible=true;load()}
    try{window.dispatchEvent(new CustomEvent('qtb:qubi-ready'))}catch(_){}
  }
  const existing=document.querySelector('[data-qubi]');if(existing||document.body)boot();else document.addEventListener('DOMContentLoaded',boot,{once:true});
})();
