(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
  const core=()=>window.QTBCreatorCore||null;
  const unified=()=>window.QTBCreatorUnified||null;
  const suite=()=>window.QTBCreatorSuite||null;
  const scenes=()=>Array.isArray(core()?.state?.plan?.scenes)?core().state.plan.scenes:[];
  let status=null, plan=null, busy=false, log=[];
  const LOG_KEY=()=>`qtb_copilot_log_v630_${unified()?.projectId||'unknown'}`;

  function loadLog(){try{log=JSON.parse(localStorage.getItem(LOG_KEY())||'[]');if(!Array.isArray(log))log=[]}catch(_){log=[]}}
  function saveLog(){try{localStorage.setItem(LOG_KEY(),JSON.stringify(log.slice(-60)))}catch(_){}}
  async function api(url,options={}){const init={...options};if(init.json!==undefined){init.method=init.method||'POST';init.headers={...(init.headers||{}),'Content-Type':'application/json'};init.body=JSON.stringify(init.json);delete init.json}const r=await fetch(url,{cache:'no-store',...init});const d=await r.json().catch(()=>null);if(!r.ok||d?.success===false)throw new Error(d?.error||`HTTP ${r.status}`);return d||{success:true}}
  function context(){
    const s=core()?.state||{}; const ss=suite()?.exportState?.()||{};
    return {projectId:unified()?.projectId||'',projectName:unified()?.getProjectName?.()||'Creator Project',article:$('article')?.value||'',duration:Number($('duration')?.value||60),ratio:$('ratio')?.value||'9:16',templateId:core()?.currentTemplateId?.()||document.body.dataset.selectedTemplateId||'',captionStyle:$('captionStyle')?.value||ss.subtitles?.preset||'',musicMood:$('musicMood')?.value||'',voice:ss.voice||{},scenes:clone(s.plan?.scenes||[])};
  }
  function actionLabel(a){
    const n=Number(a.index)+1;
    return ({set_project_duration:`Thời lượng → ${a.value}s`,set_ratio:`Tỉ lệ → ${a.value}`,set_template:`Template → ${a.value}`,set_caption_style:`Caption → ${a.value}`,set_music_mood:`Music → ${a.value}`,set_voice:`Voice → ${a.value?.voiceId||'TTS'}`,patch_scene:`Sửa scene ${n}`,duplicate_scene:`Nhân bản scene ${n}`,delete_scene:`Xóa scene ${n}`,move_scene:`Di chuyển scene ${n} → ${Number(a.toIndex)+1}`,set_asset_query:`B-roll scene ${n} → ${a.value}`,set_scene_lock:`${a.value?'Khóa':'Mở khóa'} scene ${n}`})[a.type]||a.type;
  }
  function actionDetail(a){
    if(a.type==='patch_scene')return Object.entries(a.patch||{}).map(([k,v])=>`${k}: ${String(v).slice(0,100)}`).join(' · ');
    return a.reason||'';
  }
  function render(){
    const box=$('qtbCopilot');if(!box)return;
    const ready=status?.openaiReady;
    box.innerHTML=`<div class="v630-shell">
      <div class="v630-hero"><div><span class="v630-eyebrow">CREATOR COPILOT · v6.30</span><h3>Ra lệnh cho project bằng ngôn ngữ tự nhiên</h3><p>Copilot chỉ lập kế hoạch trước. Bạn xem diff rồi mới Apply. Scene đang khóa sẽ bị chặn phía server và phía trình duyệt.</p></div><div class="v630-status ${ready?'ok':'warn'}">${ready?'OpenAI READY':'LOCAL FALLBACK'}</div></div>
      <div class="v630-compose"><textarea id="v630Command" maxlength="1200" placeholder="Ví dụ: Rút video còn 45 giây, giữ scene 1 và 4, rút gọn caption scene 3, đổi voice sang nữ miền Bắc…"></textarea><div class="v630-compose-actions"><button class="v60-btn primary" id="v630PlanBtn" ${busy?'disabled':''}>${busy?'Đang lập kế hoạch…':'✦ Lập kế hoạch'}</button><button class="v60-btn" id="v630ClearBtn" ${plan?'':'disabled'}>Xóa plan</button></div></div>
      <div class="v630-chips">${['Rút video còn 45 giây','Subtitle nổi bật kiểu TikTok','Đổi voice toàn video sang nữ','Scene 3 ít chữ hơn','Khóa scene 1','Scene 5 cần B-roll phù hợp'].map(x=>`<button type="button" data-v630-chip="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      ${plan?renderPlan():`<div class="v630-empty"><b>Chưa có kế hoạch thay đổi</b><span>Copilot chưa sửa project cho tới khi bạn bấm <strong>Apply thay đổi</strong>.</span></div>`}
      <div class="v630-log"><div class="v630-log-head"><b>Lịch sử Copilot</b><button class="qtb-mini-btn" id="v630ClearLog">Xóa log</button></div>${log.length?log.slice().reverse().slice(0,12).map(x=>`<div><span>${new Date(x.at).toLocaleString('vi-VN')}</span><b>${esc(x.command)}</b><small>${esc(x.summary)}</small></div>`).join(''):'<p>Chưa có thay đổi Copilot nào được áp dụng.</p>'}</div>
    </div>`;
    $('v630PlanBtn')?.addEventListener('click',createPlan);$('v630ClearBtn')?.addEventListener('click',()=>{plan=null;render()});$('v630ClearLog')?.addEventListener('click',()=>{log=[];saveLog();render()});
    box.querySelectorAll('[data-v630-chip]').forEach(b=>b.addEventListener('click',()=>{const q=$('v630Command');q.value=b.dataset.v630Chip;q.focus()}));
    $('v630Apply')?.addEventListener('click',applyPlan);$('v630CopyPlan')?.addEventListener('click',()=>navigator.clipboard?.writeText(JSON.stringify(plan,null,2)));
  }
  function renderPlan(){
    const actions=Array.isArray(plan.actions)?plan.actions:[];const allowed=actions.filter(a=>!a.blocked),blocked=actions.filter(a=>a.blocked);
    return `<div class="v630-plan"><div class="v630-plan-head"><div><span class="v630-eyebrow">PREVIEW DIFF</span><h3>${esc(plan.title||'Kế hoạch Copilot')}</h3><p>${esc(plan.summary||'')}</p></div><div class="v630-count"><b>${allowed.length}</b><span>thay đổi</span>${blocked.length?`<em>${blocked.length} bị chặn</em>`:''}</div></div>
      <div class="v630-actions">${actions.length?actions.map((a,i)=>`<div class="v630-action ${a.blocked?'blocked':''}"><span>${a.blocked?'🔒':'✓'}</span><div><b>${esc(actionLabel(a))}</b><p>${esc(a.blocked?(a.blockReason||'Bị chặn'):actionDetail(a))}</p></div><code>#${i+1}</code></div>`).join(''):'<div class="v630-empty compact">Không có action an toàn nào được đề xuất.</div>'}</div>
      ${plan.notes?.length?`<div class="v630-notes">${plan.notes.map(n=>`<p>• ${esc(n)}</p>`).join('')}</div>`:''}
      <div class="v630-plan-footer"><span>${plan.ai?'Lập kế hoạch bằng OpenAI':'Local fallback'} · ${Number(plan.coinCost||0)} Coin · ${Number(plan.context?.lockedScenes?.length||0)} scene đang khóa</span><div><button class="v60-btn" id="v630CopyPlan">Copy JSON</button><button class="v60-btn success" id="v630Apply" ${allowed.length?'':'disabled'}>Apply ${allowed.length} thay đổi</button></div></div></div>`;
  }
  async function createPlan(){const q=String($('v630Command')?.value||'').trim();if(q.length<2)return;busy=true;render();try{const payload={command:q,context:context()};const quote=await api('/api/video60/creator-copilot/quote',{json:payload});if(quote.maxCoins&&!window.confirm(`Dùng ${quote.provider} lập kế hoạch Copilot? Tối đa ${quote.maxCoins} Coin; trừ theo mức gọi API thực tế.`))return;const d=await api('/api/video60/creator-copilot/plan',{json:{...payload,acceptedCoins:quote.maxCoins||0}});plan=d.plan;plan.coinCost=d.coinCost||0;plan.command=q}catch(e){plan={title:'Không lập được kế hoạch',summary:e.message,actions:[],notes:[e.message],ai:false,context:{lockedScenes:[]},command:q}}finally{busy=false;render()}}
  function reflowScenes(){const list=scenes();let t=0;list.forEach((s,i)=>{let d=Math.max(.6,Number(s.end||0)-Number(s.start||0));if(!Number.isFinite(d))d=3;s.start=Number(t.toFixed(3));t+=d;s.end=Number(t.toFixed(3));s.sceneRole=i===0?'hook':i===list.length-1?'ending':'body'});if(core()?.state?.plan)core().state.plan.totalSeconds=Number(t.toFixed(3));}
  function scaleDuration(target){const list=scenes();const current=list.reduce((sum,s)=>sum+Math.max(.1,Number(s.end||0)-Number(s.start||0)),0);if(!list.length||current<=0)return;const ratio=target/current;let t=0;list.forEach(s=>{const d=Math.max(.6,(Number(s.end||0)-Number(s.start||0))*ratio);s.start=Number(t.toFixed(3));t+=d;s.end=Number(t.toFixed(3))});if(core()?.state?.plan)core().state.plan.totalSeconds=Number(t.toFixed(3));}
  function applyAction(a){const list=scenes();if(a.blocked)return false;const i=Number(a.index)||0;switch(a.type){
    case'set_project_duration':if($('duration'))$('duration').value=String(a.value);scaleDuration(Number(a.value));break;
    case'set_ratio':if($('ratio')){$('ratio').disabled=false;$('ratio').value=a.value;core()?.setPreviewRatio?.()}break;
    case'set_template':document.body.dataset.selectedTemplateId=a.value;try{localStorage.setItem('qtb.video60.templateId',a.value)}catch(_){}window.dispatchEvent(new CustomEvent('qtb:template-selected',{detail:{id:a.value,name:a.value,previewFile:''}}));break;
    case'set_caption_style':if($('captionStyle'))$('captionStyle').value=a.value;{const st=suite()?.exportState?.();if(st){st.subtitles={...(st.subtitles||{}),preset:a.value,mode:a.value==='karaoke'?'karaoke':st.subtitles?.mode||'standard'};suite()?.importState?.(st)}}break;
    case'set_music_mood':if($('musicMood'))$('musicMood').value=a.value;break;
    case'set_voice':{const st=suite()?.exportState?.();if(st){st.voice={...(st.voice||{}),...(a.value||{})};suite()?.importState?.(st)}}break;
    case'patch_scene':if(list[i]&&!list[i].locked)Object.assign(list[i],a.patch||{});break;
    case'duplicate_scene':if(list[i]&&!list[i].locked){const c=clone(list[i]);c.id=`${c.id||'scene'}-copy-${Date.now().toString(36)}`;c.locked=false;list.splice(i+1,0,c);reflowScenes()}break;
    case'delete_scene':if(list.length>1&&list[i]&&!list[i].locked){list.splice(i,1);reflowScenes()}break;
    case'move_scene':if(list[i]&&!list[i].locked){const [s]=list.splice(i,1);list.splice(Math.max(0,Math.min(list.length,Number(a.toIndex)||0)),0,s);reflowScenes()}break;
    case'set_asset_query':if(list[i]&&!list[i].locked)list[i].assetQuery=String(a.value||'').slice(0,240);break;
    case'set_scene_lock':if(list[i])list[i].locked=Boolean(a.value);break;
    default:return false;
  }return true}
  function applyPlan(){if(!plan)return;const actions=(plan.actions||[]).filter(a=>!a.blocked);if(!actions.length)return;unified()?.commit?.('copilot-before-apply');let count=0;for(const a of actions){try{if(applyAction(a))count++}catch(_){}}core()?.renderPlan?.();unified()?.renderAll?.();unified()?.commit?.('copilot-apply');log.push({at:Date.now(),command:plan.command||'',summary:`Đã áp dụng ${count}/${actions.length} thay đổi · ${plan.summary||''}`});saveLog();window.dispatchEvent(new CustomEvent('qtb:copilot-applied',{detail:{count,plan:clone(plan)}}));plan={...plan,summary:`ĐÃ ÁP DỤNG: ${count}/${actions.length} thay đổi. Có thể bấm Undo ở Timeline để quay lại.`,actions:[]};render()}
  async function loadStatus(){try{status=(await api('/api/video60/creator-copilot/status')).success===false?null:await api('/api/video60/creator-copilot/status')}catch(_){status={openaiReady:false,mode:'offline'}}render()}
  function install(){if(!core()||!unified())return setTimeout(install,100);loadLog();render();loadStatus();window.QTBCreatorCopilot={render,createPlan,getPlan:()=>clone(plan),applyPlan};}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();
