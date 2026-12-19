(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const api = async (url, body) => {
    const r = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
    const d = await r.json().catch(()=>({}));
    if(!r.ok||d.success===false) throw new Error(d.error||`HTTP ${r.status}`);
    return d;
  };
  const core = () => window.QTBCreatorCore || null;
  const unified = () => window.QTBCreatorUnified || null;
  let plan = null;
  let status = null;
  let busy = false;
  let regenerating = -1;
  let directorText = '';
  let lastMessage = '';
  let lastMessageType = '';

  function projectKey(){ return `qtb_scene_director_v410_${unified()?.projectId || 'local'}`; }
  function save(){ if(window.QTBCreatorPersistence)return;try{ localStorage.setItem(projectKey(),JSON.stringify(plan)); }catch(_){} }
  function load(){ if(window.QTBCreatorPersistence)return;try{ const x=JSON.parse(localStorage.getItem(projectKey())||'null'); if(x&&Array.isArray(x.scenes))plan=x; }catch(_){} }
  function article(){ return String($('article')?.value||'').trim(); }
  function currentStyle(){ return core()?.mergedStyle?.() || {}; }
  function message(text,type=''){ lastMessage=text||'';lastMessageType=type||'';const el=$('v410DirectorMsg'); if(!el)return;el.textContent=lastMessage;el.className=`v410-director-message ${lastMessageType}`.trim(); }

  async function loadStatus(){
    try{ const r=await fetch('/api/video60/scene-director/status',{cache:'no-store'}); status=await r.json(); }
    catch(_){ status={success:false,openaiReady:false,templatesAvailable:0}; }
    render();
  }

  function syncArticle(){ if(!directorText)directorText=article();const box=$('v410DirectorArticle'); if(box && document.activeElement!==box) box.value=directorText||article(); }

  function planPayload(){
    return {
      article:String($('v410DirectorArticle')?.value||directorText||article()).trim(),
      duration:Number($('v410DirectorDuration')?.value||$('duration')?.value||60),
      ratio:$('ratio')?.value||'9:16', topic:$('topic')?.value||'auto',brandName:$('brandName')?.value?.trim()||'',
      style:currentStyle()
    };
  }

  async function generate(){
    if(busy)return;
    const payload=planPayload();
    if(payload.article.length<30){message('Nhập bài viết/ý tưởng dài hơn một chút trước.','bad');return;}
    busy=true;render();message('AI Scene Director đang phân tích hook, nhịp kể và storyboard…');
    try{
      const quote=await api('/api/video60/scene-director/plan/quote',payload);if(quote.maxCoins&&!window.confirm(`Dùng ${quote.provider} lập storyboard? Tối đa ${quote.maxCoins} Coin; trừ theo mức gọi API thực tế.`))return;
      const d=await api('/api/video60/scene-director/plan',{...payload,acceptedCoins:quote.maxCoins||0});plan=d.plan;save();
      if($('article') && !$('article').value.trim())$('article').value=payload.article;
      unified()?.commit?.('scene-director-plan');
      message(plan.ai?`Đã tạo storyboard bằng OpenAI · ${d.coinCost||0} Coin.`:'Đã tạo storyboard nháp local; thêm OPENAI_API_KEY để phân tích sâu hơn.','ok');
    }catch(e){message(e.message,'bad');}
    finally{busy=false;render();}
  }

  function updateScene(index,field,value){
    const s=plan?.scenes?.[index]; if(!s)return;
    if(field==='seconds')value=Math.max(1.2,Math.min(12,Number(value)||s.seconds||3));
    s[field]=value; save(); unified()?.commit?.('scene-director-edit');
  }

  function toggleLock(index){ const s=plan?.scenes?.[index]; if(!s)return;s.locked=!s.locked;save();render(); }

  async function regenerate(index){
    if(regenerating>=0)return;const scene=plan?.scenes?.[index];if(!scene||scene.locked)return;
    const input=$(`v410SceneInstruction${index}`);const instruction=String(input?.value||'').trim();
    regenerating=index;render();message(`Đang viết lại cảnh ${index+1}…`);
    try{
      const payload={
        article:String($('v410DirectorArticle')?.value||directorText||article()).trim(),instruction,scene,
        previous:plan.scenes[index-1]||null,next:plan.scenes[index+1]||null,index,count:plan.scenes.length,
        duration:Number($('v410DirectorDuration')?.value||$('duration')?.value||60)
      };
      const quote=await api('/api/video60/scene-director/regenerate/quote',payload);if(quote.maxCoins&&!window.confirm(`Viết lại cảnh bằng ${quote.provider}? Tối đa ${quote.maxCoins} Coin; trừ theo mức gọi API thực tế.`))return;
      const d=await api('/api/video60/scene-director/regenerate',{...payload,acceptedCoins:quote.maxCoins||0});
      plan.scenes[index]={...d.scene,id:scene.id,locked:false};save();unified()?.commit?.('scene-director-regenerate');
      message(`Cảnh ${index+1} đã được viết lại · ${d.coinCost||0} Coin${d.scene.changeNote?` · ${d.scene.changeNote}`:''}.`,'ok');
    }catch(e){message(e.message,'bad');}
    finally{regenerating=-1;render();}
  }

  function applySuggestions({runStoryboard=false}={}){
    if(!plan)return;
    const articleBox=$('article');if(articleBox)articleBox.value=String($('v410DirectorArticle')?.value||directorText||article()).trim();
    if($('duration')){$('duration').value=String(Math.max(15,Math.min(60,Math.round(Number($('v410DirectorDuration')?.value||60)))));$('duration').dispatchEvent(new Event('change',{bubbles:true}));}
    if($('captionStyle') && plan.suggestedCaptionStyle)$('captionStyle').value=plan.suggestedCaptionStyle;
    if($('musicMood') && plan.suggestedMusicMood)$('musicMood').value=plan.suggestedMusicMood;
    if(plan.suggestedTemplateId){
      document.body.dataset.selectedTemplateId=plan.suggestedTemplateId;
      try{localStorage.setItem('qtb.video60.templateId',plan.suggestedTemplateId)}catch(_){}
      window.dispatchEvent(new CustomEvent('qtb:template-selected',{detail:{id:plan.suggestedTemplateId,name:plan.suggestedTemplateId,previewFile:''}}));
    }
    unified()?.commit?.('scene-director-apply');
    if(runStoryboard){
      if(!core()?.state?.sourceFile){message('Đã áp dụng Director. Chọn Video của bạn rồi bấm “AI tạo Storyboard AI” để lấy timestamp thật.','ok');return;}
      message('Đã áp dụng Director; đang chuyển sang storyboard timestamp thật từ video nguồn…','ok');
      setTimeout(()=>$('planBtn')?.click(),180);
    } else message('Đã áp dụng template/caption/music và định hướng Scene Director vào Creator.','ok');
  }

  function reset(){ if(!confirm('Xóa storyboard AI Scene Director hiện tại?'))return;plan=null;save();render();message('Đã xóa storyboard Director.'); }

  function sceneMarkup(s,i){
    const duration=Number(s.seconds||Math.max(1.2,Number(s.end||0)-Number(s.start||0))).toFixed(1);
    return `<div class="v410-scene ${s.locked?'locked':''}">
      <div class="v410-scene-index">${String(i+1).padStart(2,'0')}</div>
      <div class="v410-scene-main">
        <div class="v410-scene-head"><input data-v410-field="headline" data-v410-index="${i}" maxlength="${plan?.referenceAIJobId?120:160}" value="${esc(s.headline||'')}"></div>
        <div class="v410-scene-meta"><span>${esc(s.sceneRole||'body')}</span><span>${duration}s</span><span>${esc(s.cameraMove||'static')}</span><span>${esc(s.motionMode||'clean')}</span><span>${esc(s.transition||'cut')}</span>${s.locked?'<span>🔒 LOCKED</span>':''}</div>
        <textarea data-v410-field="narration" data-v410-index="${i}" maxlength="${plan?.referenceAIJobId?400:900}">${esc(s.narration||'')}</textarea>
        <div class="v410-scene-brief"><b>Visual:</b> ${esc(s.visualBrief||'—')}<br><b>Asset query:</b> ${esc(s.assetQuery||'—')}</div>
        <div class="v410-inline-instruction ${regenerating===i?'show':''}" id="v410SceneInstructionWrap${i}"><input id="v410SceneInstruction${i}" placeholder="Ví dụ: hook mạnh hơn, ít chữ hơn, đổi góc kể…"><button class="v60-btn primary" data-v410-regen-confirm="${i}" type="button">Gửi</button></div>
      </div>
      <div class="v410-scene-actions"><button class="qtb-mini-btn" data-v410-lock="${i}" type="button">${s.locked?'🔓 Mở khóa':'🔒 Khóa'}</button>${plan?.referenceAIJobId?'':`<button class="qtb-mini-btn" data-v410-regen="${i}" type="button" ${s.locked||regenerating>=0?'disabled':''}>↻ Viết lại</button>`}</div>
    </div>`;
  }

  function render(){
    const box=$('qtbSceneDirector');if(!box)return;
    const openai=status?.openaiReady;
    box.innerHTML=`<div class="v410-director">
      <div class="v410-director-hero"><div><b>AI Scene Director · v4.10</b><span>Phân tích nội dung trước khi dựng timestamp thật: hook → cấu trúc cảnh → template → caption/music → lock/regenerate từng scene.</span></div><div class="v410-director-status"><span class="${openai?'ok':'warn'}">${openai?'OpenAI READY':'OpenAI chưa cấu hình'}</span><span>${Number(status?.templatesAvailable||0)} template dựng thật</span></div></div>
      <div class="v410-director-grid">
        <div class="v410-director-card"><h4>Nội dung để Director phân tích</h4><textarea id="v410DirectorArticle" placeholder="Dán bài viết, ý tưởng, script hoặc nội dung sản phẩm…">${esc(directorText||article())}</textarea><div class="v410-director-actions"><button class="v60-btn primary" id="v410GenerateDirector" type="button" ${busy?'disabled':''}>${busy?'Đang phân tích…':'✦ Tạo storyboard Director'}</button>${plan?'<button class="v60-btn" id="v410ResetDirector" type="button">Xóa Director</button>':''}</div><div class="v410-director-message ${esc(lastMessageType)}" id="v410DirectorMsg">${esc(lastMessage)}</div></div>
        <div class="v410-director-card"><h4>Điều kiện đầu ra</h4><div class="v410-director-fields"><div class="v410-director-field"><label>Thời lượng</label><select id="v410DirectorDuration">${[15,30,45,60].map(n=>`<option value="${n}" ${Number($('duration')?.value||60)===n?'selected':''}>${n} giây</option>`).join('')}</select></div><div class="v410-director-field"><label>Tỉ lệ</label><input disabled value="${esc($('ratio')?.value||'9:16')}"></div><div class="v410-director-field"><label>Chủ đề</label><input disabled value="${esc($('topic')?.value||'auto')}"></div><div class="v410-director-field"><label>Project</label><input disabled value="${esc(unified()?.getProjectName?.()||'Creator Project')}"></div></div><div class="v410-director-actions">${plan?'<button class="v60-btn" id="v410ApplyDirector" type="button">Áp dụng gợi ý</button><button class="v60-btn success" id="v410RunStoryboard" type="button">→ Tạo storyboard từ video nguồn</button>':''}</div></div>
      </div>
      ${plan?`<div class="v410-director-summary"><div><h3>${esc(plan.title||'Storyboard')}</h3><p><b>Hook:</b> ${esc(plan.hook||'—')}</p><p>${esc(plan.summary||'')}</p><p><b>Chiến lược:</b> ${esc(plan.strategy||'—')}</p></div><div class="v410-director-suggestions"><span>Template: ${esc(plan.suggestedTemplateId||'Tự chọn')}</span><span>Voice: ${esc(plan.suggestedVoice||'coral')}</span><span>Music: ${esc(plan.suggestedMusicMood||'auto')}</span><span>Caption: ${esc(plan.suggestedCaptionStyle||'tiktok')}</span></div></div><div class="v410-scene-list">${plan.scenes.map(sceneMarkup).join('')}</div>`:'<div class="v410-director-empty"><b>Chưa có storyboard Director</b>Dán nội dung và bấm “Tạo storyboard Director”. Director không render ngay; nó tạo định hướng sạch trước, sau đó Creator dùng video nguồn để lấy timestamp thật.</div>'}
    </div>`;
    $('v410DirectorArticle')?.addEventListener('input',e=>{directorText=e.target.value;});
    $('v410GenerateDirector')?.addEventListener('click',generate);$('v410ResetDirector')?.addEventListener('click',reset);$('v410ApplyDirector')?.addEventListener('click',()=>applySuggestions({runStoryboard:false}));$('v410RunStoryboard')?.addEventListener('click',()=>applySuggestions({runStoryboard:true}));
    box.querySelectorAll('[data-v410-field]').forEach(el=>el.addEventListener('change',()=>updateScene(Number(el.dataset.v410Index),el.dataset.v410Field,el.value)));
    box.querySelectorAll('[data-v410-lock]').forEach(el=>el.addEventListener('click',()=>toggleLock(Number(el.dataset.v410Lock))));
    box.querySelectorAll('[data-v410-regen]').forEach(el=>el.addEventListener('click',()=>{const i=Number(el.dataset.v410Regen);const wrap=$(`v410SceneInstructionWrap${i}`);wrap?.classList.add('show');$(`v410SceneInstruction${i}`)?.focus();}));
    box.querySelectorAll('[data-v410-regen-confirm]').forEach(el=>el.addEventListener('click',()=>regenerate(Number(el.dataset.v410RegenConfirm))));
  }

  function install(){
    if(!core())return setTimeout(install,100);load();directorText=article();render();loadStatus();
    window.addEventListener('qtb:creator-core-ready',()=>{syncArticle();render()});
    document.addEventListener('input',e=>{if(e.target?.id==='article'){directorText=e.target.value;syncArticle();}});
  }
  function importReferencePlan(incoming){
    if(!incoming?.referenceAIJobId||!Array.isArray(incoming.scenes)||incoming.scenes.length<3||incoming.scenes.length>10)throw Error('Bản nháp AI không hợp lệ.');
    if(plan&&!confirm('Thay bản nháp Scene Director hiện tại bằng storyboard từ video mẫu?'))return false;
    plan=JSON.parse(JSON.stringify(incoming));directorText=String(incoming.article||'');
    if($('article'))$('article').value=directorText;save();render();unified()?.commit?.('reference-ai-director');
    message('Đã nhập bản nháp. Sửa tiêu đề/lời đọc từng cảnh rồi dùng nút Áp dụng vào video nguồn ở phần AI video mẫu.','ok');
    document.querySelector('.qtb-creator-tab[data-target="qtbDirectorPanel"]')?.click();
    for(let parent=$('qtbSceneDirector')?.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
    $('qtbSceneDirector')?.scrollIntoView({behavior:'smooth',block:'start'});return true;
  }
  window.QTBSceneDirector={restorePlan(next){plan=next?.scenes?JSON.parse(JSON.stringify(next)):null;directorText=String(next?.article||'');save();render();},importReferencePlan,exportPlan:()=>plan?JSON.parse(JSON.stringify(plan)):null,render,generate,applySuggestions};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();
