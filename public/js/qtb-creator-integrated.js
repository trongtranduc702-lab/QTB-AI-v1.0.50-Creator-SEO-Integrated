(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const PROJECT_KEY = 'qtb_creator_unified_project_v320';
  const LEGACY_HISTORY_KEY = 'qtb_creator_unified_history_v320';
  const WORKSPACE_KEY = 'qtb_active_workspace_v870';
  const projectId = (() => {
    try {
      const fromUrl = new URLSearchParams(location.search).get('project');
      if (/^[a-zA-Z0-9_-]{6,100}$/.test(String(fromUrl || ''))) { localStorage.setItem(PROJECT_KEY, fromUrl); return fromUrl; }
      return localStorage.getItem(PROJECT_KEY) || ('local-' + crypto.randomUUID());
    } catch (_) { return 'local-' + Date.now(); }
  })();
  const HISTORY_KEY = `qtb_creator_unified_history_v400_${projectId}`;
  const PROJECT_NAME_KEY = `qtb_creator_project_name_v400_${projectId}`;
  const EMERGENCY_KEY = `qtb_creator_emergency_v106_${projectId}`;
  try { localStorage.setItem(PROJECT_KEY, projectId); } catch (_) {}
  let projectName = 'Creator Project';
  let activeWorkspace = null;
  let workspacePromise = null;
  let selectedScene = 0;
  let history = [];
  let historyIndex = -1;
  let autosaveTimer = 0;
  let lastFingerprint = '';
  let serverRevision = null;
  let runtime = null;
  let videoJobs = [];
  let libraryQueue = null;
  let libraryRefreshTimer = 0;
  let libraryFilter = 'all';
  let librarySearch = '';
  let reviews = [];
  let exportPreset = 'tiktok';
  const PRESETS = {
    tiktok:{name:'TikTok / Reels',ratio:'9:16',duration:60,note:'1080×1920 · social safe zone'},
    shorts:{name:'YouTube Shorts',ratio:'9:16',duration:60,note:'1080×1920 · caption safe'},
    square:{name:'Square Social',ratio:'1:1',duration:60,note:'1080×1080'},
    youtube:{name:'YouTube',ratio:'16:9',duration:60,note:'1920×1080'},
    portrait:{name:'Portrait Feed',ratio:'4:5',duration:60,note:'1080×1350'},
    master:{name:'Master',ratio:'16:9',duration:60,note:'High quality master profile'}
  };
  const core = () => window.QTBCreatorCore || null;
  const state = () => core()?.state || null;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const scenes = () => Array.isArray(state()?.plan?.scenes) ? state().plan.scenes : [];
  const fingerprint = () => {
    const s=state(); if(!s) return '';
    try { return JSON.stringify({plan:s.plan,style:s.style,templateData:s.templateData,ratio:$('ratio')?.value,duration:$('duration')?.value,article:$('article')?.value,brandName:$('brandName')?.value,creatorSuite:window.QTBCreatorSuite?.exportState?.()||null}); } catch (_) { return ''; }
  };
  function snapshot(reason='autosave') {
    const s=state(); if(!s) return null;
    const snap={version:2,reason,at:Date.now(),projectId,data:{projectSettings:core()?.exportProjectData?.()||null,plan:s.plan?JSON.parse(JSON.stringify(s.plan)):null,style:s.style?JSON.parse(JSON.stringify(s.style)):null,styleSource:s.styleSource,templateData:s.templateData?JSON.parse(JSON.stringify(s.templateData)):null,ratio:$('ratio')?.value||'9:16',duration:$('duration')?.value||'60',article:$('article')?.value||'',brandName:$('brandName')?.value||'',topic:$('topic')?.value||'auto',reviews:JSON.parse(JSON.stringify(reviews)),creatorSuite:window.QTBCreatorSuite?.exportState?.()||null}};Object.defineProperty(snap,'_files',{value:core().projectFiles()});return snap;
  }
  // EMERGENCY_KEY v106 is retained as a migration marker only. Unscoped legacy
  // drafts are never restored across accounts. Durable Files now live in owner-scoped IndexedDB.
  function loadHistory(){history=[];historyIndex=-1}
  function saveHistory(){}
  function saveEmergency(){}
  async function resolveWorkspace(){
    if(activeWorkspace)return activeWorkspace;
    if(workspacePromise)return workspacePromise;
    workspacePromise=(async()=>{
      try{
        const r=await fetch('/api/workspaces',{cache:'no-store'});const d=await r.json();
        if(!r.ok||d.success===false)return null;
        const list=Array.isArray(d.workspaces)?d.workspaces:[];
        let preferred='';try{preferred=localStorage.getItem(WORKSPACE_KEY)||''}catch(_){}
        activeWorkspace=list.find(x=>x.id===preferred&&['editor','admin','owner'].includes(x.role))||list.find(x=>['editor','admin','owner'].includes(x.role))||null;
        if(activeWorkspace)try{localStorage.setItem(WORKSPACE_KEY,activeWorkspace.id)}catch(_){}
        renderWorkspaceTarget();return activeWorkspace;
      }catch(_){return null}
      finally{workspacePromise=null}
    })();
    return workspacePromise;
  }
  function renderWorkspaceTarget(){
    const host=document.querySelector('.qtb-autosave');if(!host)return;
    let link=$('qtbWorkspaceTarget');
    if(!link){link=document.createElement('a');link.id='qtbWorkspaceTarget';link.className='qtb-badge';link.href='/workspace.html';link.style.textDecoration='none';host.appendChild(link)}
    link.textContent=activeWorkspace?`Workspace · ${activeWorkspace.name}`:'Workspace · tự động';
    link.title='Project được autosave vào Workspace này';
  }
  function commit(reason='manual'){
    const snap=snapshot(reason);if(!snap)return;
    if(!history.length||JSON.stringify(history[historyIndex]?.data)!==JSON.stringify(snap.data)){history=history.slice(0,historyIndex+1);history.push(snap);if(history.length>30)history=history.slice(-30);historyIndex=history.length-1;renderHistory()}
    window.QTBCreatorPersistence?.changed();
  }
  async function restore(snap,files,sourceId){
    if(!snap?.data)return;const d=snap.data;
    if(!d.projectSettings)d.projectSettings={fields:{ratio:d.ratio||'9:16',duration:String(d.duration||60),article:d.article||'',brandName:d.brandName||'',topic:d.topic||'auto'},templateId:d.plan?.templateId||'',sourceDuration:0};
    const restoredFiles=files||snap._files||core().projectFiles();await core().restoreProjectData(d,restoredFiles,sourceId===undefined?(restoredFiles.sourceId||''):sourceId);
    reviews=Array.isArray(d.reviews)?JSON.parse(JSON.stringify(d.reviews)):[];renderAll();
  }
  function updateAutosaveLabel(text){const el=$('qtbAutosaveText');if(el)el.textContent=text}
  function scheduleAutosave(){window.QTBCreatorPersistence?.changed()}
  function renderTimeline(){if(window.QTBCreatorSuite?.renderTimeline)return window.QTBCreatorSuite.renderTimeline();const box=$('qtbTimeline');if(!box)return;const list=scenes();if(!list.length){box.innerHTML='<div class="qtb-note">Tạo Storyboard AI trước để timeline xuất hiện.</div>';return}box.innerHTML=list.map((s,i)=>{const dur=Math.max(.1,Number(s.end||0)-Number(s.start||0));return `<div class="qtb-clip ${i===selectedScene?'active':''}" data-scene="${i}"><div class="qtb-clip-head"><b>Cảnh ${i+1}</b><small>${dur.toFixed(1)}s</small></div><p>${esc(s.caption||s.reason||'Chưa có caption')}</p><div class="qtb-clip-actions"><button class="qtb-mini-btn" data-act="prev" ${i===0?'disabled':''}>←</button><button class="qtb-mini-btn" data-act="next" ${i===list.length-1?'disabled':''}>→</button><button class="qtb-mini-btn" data-act="open">Chỉnh</button></div></div>`}).join('');box.querySelectorAll('[data-scene]').forEach(card=>{const i=Number(card.dataset.scene);card.onclick=(e)=>{selectedScene=i;if(e.target.dataset.act==='prev'&&i>0){[list[i-1],list[i]]=[list[i],list[i-1]];selectedScene=i-1;core()?.renderPlan?.();commit('timeline-edit')}else if(e.target.dataset.act==='next'&&i<list.length-1){[list[i+1],list[i]]=[list[i],list[i+1]];selectedScene=i+1;core()?.renderPlan?.();commit('timeline-edit')}core()?.previewScene?.(selectedScene);renderAll()}})}
  function renderInspector(){const box=$('qtbInspector');if(!box)return;const s=scenes()[selectedScene];if(!s){box.innerHTML='<div class="qtb-note">Chọn một cảnh trong Timeline để chỉnh.</div>';return}const dur=Math.max(.8,Number(s.end)-Number(s.start));box.innerHTML=`<div class="qtb-form"><label>Caption</label><textarea id="qiCaption">${esc(s.caption||'')}</textarea></div><div class="qtb-form"><label>Lý do / nội dung phụ</label><textarea id="qiReason">${esc(s.reason||'')}</textarea></div><div class="qtb-form-row"><div class="qtb-form"><label>Thời lượng (giây)</label><input id="qiDuration" type="number" min="0.8" step="0.1" value="${dur.toFixed(1)}"></div><div class="qtb-form"><label>Transition</label><select id="qiTransition">${['cut','fade','slide_left','slide_right','zoom','whip'].map(v=>`<option ${s.transition===v?'selected':''}>${v}</option>`).join('')}</select></div></div><div class="qtb-form-row"><div class="qtb-form"><label>Camera</label><select id="qiCamera">${['static','push_in','pull_out','pan_left','pan_right','tilt_up','tilt_down','tracking','parallax','handheld','whip_left','whip_right','crash_zoom'].map(v=>`<option ${s.cameraMove===v?'selected':''}>${v}</option>`).join('')}</select></div><div class="qtb-form"><label>Media index</label><input id="qiMedia" type="number" min="-1" step="1" value="${Number.isInteger(s.assetIndex)?s.assetIndex:-1}"></div></div><div class="qtb-toolbar"><button class="v60-btn primary" id="qiApply">Áp dụng cảnh</button><button class="v60-btn" id="qiPreview">Xem cảnh</button></div>`;
    $('qiApply').onclick=()=>{s.caption=$('qiCaption').value;s.reason=$('qiReason').value;s.end=Number(s.start)+Math.max(.8,Number($('qiDuration').value)||dur);s.transition=$('qiTransition').value;if(s.cameraMove!==$('qiCamera').value){delete s.cameraPath;delete s.customMotion;if(s.assetTransform)s.assetTransform.motion='static';s.cameraExplicit=true}s.cameraMove=$('qiCamera').value;s.assetIndex=Math.floor(Number($('qiMedia').value));s.useMedia=s.assetIndex>=0;core()?.renderPlan?.();commit('scene-edit');renderAll()};$('qiPreview').onclick=()=>core()?.previewScene?.(selectedScene)
  }
  function renderAssets(){if(window.QTBCreatorSuite?.renderAssets)return window.QTBCreatorSuite.renderAssets();const box=$('qtbAssets');if(!box)return;const items=state()?.media||[];if(!items.length){box.innerHTML='<div class="qtb-note">Chưa có B-roll. Media bạn thêm ở bước B-roll của trang Creator sẽ xuất hiện ở đây và có thể gán theo asset index.</div>';return}box.innerHTML=`<div class="qtb-list">${items.map((x,i)=>`<div class="qtb-list-row"><span class="qtb-badge">#${i}</span><div><b>${esc(x.file?.name||'Media')}</b><p>${x.file?.type||'media'} · ${Math.round((x.file?.size||0)/1024)} KB</p></div><button class="qtb-mini-btn" data-assign="${i}">Gán cảnh ${selectedScene+1}</button></div>`).join('')}</div>`;box.querySelectorAll('[data-assign]').forEach(btn=>btn.onclick=()=>{const s=scenes()[selectedScene];if(!s)return;s.assetIndex=Number(btn.dataset.assign);s.useMedia=true;core()?.renderPlan?.();commit('asset-assign');renderAll()})}
  function renderReview(){const box=$('qtbReview');if(!box)return;box.innerHTML=`<div class="qtb-form-row"><div class="qtb-form"><label>Scene</label><select id="qrScene">${scenes().map((_,i)=>`<option value="${i}">Cảnh ${i+1}</option>`).join('')}</select></div><div class="qtb-form"><label>Trạng thái</label><select id="qrStatus"><option value="needs-changes">Needs changes</option><option value="approved">Approved</option><option value="note">Note</option></select></div></div><div class="qtb-form" style="margin-top:8px"><label>Comment / review note</label><textarea id="qrText" placeholder="Ghi chú cho cảnh này..."></textarea></div><div class="qtb-toolbar"><button class="v60-btn" id="qrAdd">+ Thêm review</button></div><div class="qtb-list" id="qrList" style="margin-top:10px"></div>`;const list=$('qrList');list.innerHTML=reviews.length?reviews.slice().reverse().map((r,ri)=>{const i=reviews.length-1-ri;const cls=r.status==='approved'?'ok':r.status==='needs-changes'?'bad':'warn';return `<div class="qtb-list-row"><span class="qtb-badge ${cls}">${esc(r.status)}</span><div><b>Cảnh ${r.scene+1}</b><p>${esc(r.text)}</p></div><button class="qtb-mini-btn" data-resolve="${i}">${r.resolved?'Mở lại':'Resolve'}</button></div>`}).join(''):'<div class="qtb-note">Chưa có review note.</div>';$('qrAdd').onclick=()=>{const text=$('qrText').value.trim();if(!text)return;reviews.push({id:'review-'+Date.now(),scene:Number($('qrScene').value)||0,status:$('qrStatus').value,text,resolved:false,at:Date.now()});commit('review');renderReview()};list.querySelectorAll('[data-resolve]').forEach(b=>b.onclick=()=>{const r=reviews[Number(b.dataset.resolve)];if(!r)return;r.resolved=!r.resolved;commit('review');renderReview()})}
  function quality(){const list=scenes(),issues=[];let score=100;if(!list.length){return{score:0,issues:[['bad','Chưa có storyboard','Tạo storyboard trước khi xuất.']]}}const total=list.reduce((a,s)=>a+Math.max(0,Number(s.end)-Number(s.start)),0);if(total<8){score-=25;issues.push(['bad','Video quá ngắn',`Timeline hiện chỉ ${total.toFixed(1)}s.`])}list.forEach((s,i)=>{const d=Math.max(0,Number(s.end)-Number(s.start));if(d<.8){score-=12;issues.push(['bad',`Cảnh ${i+1} quá ngắn`,`${d.toFixed(1)}s`])}if(String(s.caption||'').length>110){score-=5;issues.push(['warn',`Caption cảnh ${i+1} dài`,'Nên rút gọn để đọc tốt trên mobile.'])}if(i>0&&s.transition==='whip'&&d<2){score-=3;issues.push(['warn',`Transition cảnh ${i+1} hơi nặng`,'Whip trên cảnh ngắn dễ gây gấp.'])}});const withMedia=list.filter(s=>s.useMedia).length;if(withMedia===0){score-=8;issues.push(['warn','Chưa dùng B-roll','Có thể giữ text/source video, nhưng độ đa dạng hình ảnh thấp.'])}const caps=list.filter(s=>String(s.caption||'').trim()).length;if(caps<list.length){score-=8;issues.push(['warn','Có cảnh thiếu caption',`${list.length-caps} cảnh chưa có caption.`])}const pendingReviews=reviews.filter(r=>!r.resolved&&r.status==='needs-changes');if(pendingReviews.length){score-=Math.min(30,pendingReviews.length*10);issues.push(['bad','Review còn yêu cầu sửa',`${pendingReviews.length} review chưa resolve.`])}if(!issues.length)issues.push(['ok','Sẵn sàng xuất','Không phát hiện blocker lớn trong storyboard hiện tại.']);return{score:Math.max(0,Math.round(score)),issues,total}}
  function renderQA(){const q=quality(),ring=$('qtbScoreRing'),n=$('qtbScore'),list=$('qtbQAList');if(ring)ring.style.setProperty('--score',q.score+'%');if(n)n.textContent=q.score;if(list)list.innerHTML=q.issues.map(([type,title,desc])=>`<div class="qtb-list-row"><span class="qtb-badge ${type}">${type==='ok'?'OK':type==='bad'?'BLOCK':'WARN'}</span><div><b>${esc(title)}</b><p>${esc(desc)}</p></div></div>`).join('');const ready=$('qtbReadyText');if(ready)ready.textContent=q.score>=80&&!q.issues.some(x=>x[0]==='bad')?'Ready for final render':'Cần kiểm tra trước khi render'}
  function renderHistory(){const box=$('qtbHistory');if(!box)return;if(!history.length){box.innerHTML='<div class="qtb-note">History sẽ tự lưu khi bạn sửa timeline/scene và autosave.</div>';return}box.innerHTML=history.slice().reverse().map((h,ri)=>{const i=history.length-1-ri;return `<div class="qtb-list-row"><span class="qtb-badge ${i===historyIndex?'ok':''}">${i===historyIndex?'HIỆN TẠI':'V'+(i+1)}</span><div><b>${esc(h.reason||'snapshot')}</b><p>${new Date(h.at).toLocaleString('vi-VN')}</p></div><button class="qtb-mini-btn" data-restore="${i}">Khôi phục</button></div>`}).join('');box.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>{const i=Number(b.dataset.restore);historyIndex=i;restore(history[i]);commit('restore')})}
  function renderExports(){const box=$('qtbExportPresets');if(!box)return;box.innerHTML=Object.entries(PRESETS).map(([id,p])=>`<div class="qtb-export-card ${id===exportPreset?'active':''}" data-preset="${id}"><b>${p.name}</b><span>${p.ratio} · ${p.note}</span></div>`).join('');box.querySelectorAll('[data-preset]').forEach(card=>card.onclick=()=>{exportPreset=card.dataset.preset;const p=PRESETS[exportPreset];if($('ratio')&&!$('ratio').disabled){$('ratio').value=p.ratio;core()?.setPreviewRatio?.()}if($('duration'))$('duration').value=String(p.duration);renderExports();scheduleAutosave()})}
  function renderBatch(){
    const box=$('qtbBatch');if(!box)return;
    const templateLocked=Boolean(core()?.currentTemplateId?.());
    const supported=Object.entries(PRESETS).filter(([id])=>['tiktok','shorts','square','youtube','portrait'].includes(id));
    box.innerHTML=`<div class="qtb-note">Batch render sẽ <b>xếp toàn bộ job vào hàng chờ ngay</b>, không chờ từng video chạy xong. Render Center xử lý theo priority + concurrency.</div><div class="v400-batch-grid">${supported.map(([id,p])=>{const disabled=templateLocked&&p.ratio!=='9:16';return `<label class="v400-batch-option ${disabled?'disabled':''}"><input type="checkbox" data-batch-preset="${id}" ${id==='tiktok'?'checked':''} ${disabled?'disabled':''}><div><b>${p.name}</b><span>${p.ratio} · ${p.note}${disabled?' · template hiện tại khóa 9:16':''}</span></div></label>`}).join('')}</div><div class="v400-batch-footer"><label>Ưu tiên <select id="qtbBatchPriority"><option value="high">Cao</option><option value="normal" selected>Bình thường</option><option value="low">Thấp</option></select></label><div class="qtb-toolbar no-margin"><button class="v60-btn primary" id="qtbRunBatch">＋ Xếp batch vào hàng chờ</button><button class="v60-btn" id="qtbOpenQueue">Mở hàng chờ</button></div></div><div class="qtb-note" id="qtbBatchMsg"></div>`;
    $('qtbOpenQueue').onclick=()=>document.querySelector('[data-target="qtbQueuePanel"]')?.click();
    $('qtbRunBatch').onclick=async()=>{
      const ids=[...box.querySelectorAll('[data-batch-preset]:checked')].map(x=>x.dataset.batchPreset);
      if(!ids.length){$('qtbBatchMsg').textContent='Chọn ít nhất một preset.';return}
      const btn=$('qtbRunBatch');btn.disabled=true;
      try{
        const q=quality();if(q.score<50||q.issues?.some(x=>x[0]==='bad'))throw new Error('Final QA đang có blocker. Sửa trước khi chạy batch.');
        commit('pre-batch');
        const preflight=await core()?.loadPreflight?.();if(!preflight?.ready)throw new Error('Preflight còn blocker bắt buộc.');
        const priority=$('qtbBatchPriority').value||'normal';
        const batchGroup='batch-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
        const jobs=[];
        for(let i=0;i<ids.length;i++){
          const id=ids[i],p=PRESETS[id];
          $('qtbBatchMsg').textContent=`Đang xếp ${i+1}/${ids.length}: ${p.name}…`;
          const job=await core()?.enqueueRenderJob?.(0,{skipPreflight:true,skipQA:true,ratio:p.ratio,priority,batchGroup,exportPreset:id,label:`${p.name} · ${new Date().toLocaleTimeString('vi-VN')}`});
          if(job)jobs.push(job);
        }
        $('qtbBatchMsg').textContent=`Đã xếp ${jobs.length}/${ids.length} job vào hàng chờ. Bạn có thể rời tab này; queue vẫn chạy nền.`;
        window.QTBCreatorComplete?.loadQueue?.();loadVideoLibrary();
      }catch(e){$('qtbBatchMsg').textContent=e.message||'Không xếp được batch.'}
      finally{btn.disabled=false}
    }
  }
  async function loadRuntime(){try{const r=await fetch('/api/video60/studio-runtime',{cache:'no-store'});runtime=await r.json()}catch(_){runtime={success:false}}renderRuntime()}
  function renderRuntime(){const box=$('qtbRuntime');if(!box)return;if(!runtime){box.innerHTML='<div class="qtb-note">Đang đọc runtime…</div>';return}const c=runtime.components||{};const items=[['QTB Web',c.webReady,'server/index.js'],['Creator page',c.creatorPageReady,'/video60.html'],['FFmpeg',c.ffmpegReady,'proxy/render'],['Remotion engine',c.remotionReady,'template-engine'],['Creator modules',c.creatorModulesReady,`${runtime.creatorModules||0} modules`],['OpenAI',c.openaiReady,'storyboard hiện tại'],['Gemini (optional)',c.geminiReady,'provider nâng cao'],['Pexels (optional)',c.pexelsReady,'B-roll provider'],['Worker scripts',c.workerReady,'render queue/infra'],['Render Center',c.renderCenterReady,`active ${runtime.renderQueue?.active||0} · queued ${runtime.renderQueue?.queued||0}`]];box.innerHTML=`<div class="qtb-runtime-grid">${items.map(([name,ok,desc])=>`<div class="qtb-runtime-item ${ok?'ok':'warn'}"><i class="qtb-runtime-dot"></i><div><b>${name}</b><small>${desc} · ${ok?'ready':'chưa cấu hình'}</small></div></div>`).join('')}</div><div class="qtb-note">Node ${esc(runtime.node||'')} · Full web integration ${esc(runtime.integrationVersion||'')}</div>`}
  const jobStatusLabel=s=>({queued:'Đang chờ',running:'Đang render',completed:'Hoàn tất',failed:'Lỗi',cancelled:'Đã hủy'}[s]||s||'—');
  const jobStatusClass=s=>s==='completed'?'ok':s==='failed'?'bad':s==='cancelled'?'warn':s==='running'?'ok':'warn';
  function renderVideoLibrary(){
    const box=$('qtbVideoLibrary');if(!box)return;
    const search=librarySearch.trim().toLowerCase();
    const rows=videoJobs.filter(job=>(libraryFilter==='all'||job.status===libraryFilter)&&(!search||`${job.label||''} ${job.sourceName||''} ${job.templateId||''} ${job.exportPreset||''}`.toLowerCase().includes(search)));
    box.innerHTML=`<div class="v400-library-toolbar"><select id="qtbLibFilter"><option value="all">Tất cả trạng thái</option><option value="queued">Đang chờ</option><option value="running">Đang render</option><option value="completed">Hoàn tất</option><option value="failed">Lỗi</option><option value="cancelled">Đã hủy</option></select><input id="qtbLibSearch" placeholder="Tìm tên, template, preset…" value="${esc(librarySearch)}"><button class="v60-btn" id="qtbLibCleanup" type="button">Dọn job đã kết thúc</button></div><div class="v330-library-summary"><span>${rows.length}/${videoJobs.length} job gần đây</span><span>${libraryQueue?`${libraryQueue.active||0} đang chạy · ${libraryQueue.queued||0} chờ · concurrency ${libraryQueue.concurrency||1}${libraryQueue.paused?' · PAUSED':''}`:''}</span></div>${rows.length?`<div class="qtb-list">${rows.map(job=>{const pct=Math.max(0,Math.min(100,Number(job.progress)||0));const when=new Date(job.createdAt||Date.now()).toLocaleString('vi-VN');const meta=[job.preview?'Preview':'Final',job.templateId||'Free-style',job.exportPreset||'',job.duration?`${Number(job.duration).toFixed(1)}s`:job.scenes?`${job.scenes} cảnh`:'',job.sizeBytes?`${(job.sizeBytes/1024/1024).toFixed(1)} MB`:'',job.priority?`priority ${job.priority}`:'',job.qualityGate?.verdict?`QA ${job.qualityGate.verdict} ${job.qualityGate.score??''}`:''].filter(Boolean).join(' · ');return `<div class="qtb-list-row v330-library-job" data-lib-job="${esc(job.id)}"><span class="qtb-badge ${jobStatusClass(job.status)}">${esc(jobStatusLabel(job.status))}</span><div><b>${esc(job.label||job.sourceName||'Creator video')}</b><p>${esc(meta)} · ${esc(when)}</p><div class="v330-library-progress"><i style="width:${pct}%"></i></div>${job.error?`<small class="v330-library-error">${esc(job.error)}</small>`:''}</div><div class="v330-library-actions">${job.status==='queued'?`<select class="v400-library-priority" data-lib-priority="${esc(job.id)}"><option value="high" ${job.priority==='high'?'selected':''}>Cao</option><option value="normal" ${!job.priority||job.priority==='normal'?'selected':''}>Thường</option><option value="low" ${job.priority==='low'?'selected':''}>Thấp</option></select>`:''}${['queued','running'].includes(job.status)?`<button class="qtb-mini-btn" data-track-job="${esc(job.id)}">Theo dõi</button><button class="qtb-mini-btn danger" data-cancel-job="${esc(job.id)}">Hủy</button>`:''}${job.outputUrl?`<a class="qtb-mini-btn" href="${esc(job.outputUrl)}" target="_blank" rel="noopener">Mở</a><a class="qtb-mini-btn" href="${esc(job.outputUrl)}" download="${esc(job.outputName||'qtb-video.mp4')}">Tải</a>`:''}${job.status==='completed'&&!job.preview?`<button class="qtb-mini-btn" data-quality-job="${esc(job.id)}">QA${job.qualityGate?.score!=null?` ${esc(job.qualityGate.score)}`:''}</button>`:''}${['failed','cancelled'].includes(job.status)?`<button class="qtb-mini-btn" data-retry-job="${esc(job.id)}">Retry</button>`:''}<button class="qtb-mini-btn" data-duplicate-job="${esc(job.id)}">Nhân bản</button>${['completed','failed','cancelled'].includes(job.status)?`<button class="qtb-mini-btn danger" data-delete-job="${esc(job.id)}">Xóa</button>`:''}</div></div>`}).join('')}</div>`:'<div class="qtb-note">Không có job phù hợp bộ lọc.</div>'}`;
    $('qtbLibFilter').value=libraryFilter;$('qtbLibFilter').onchange=e=>{libraryFilter=e.target.value;renderVideoLibrary()};$('qtbLibSearch').oninput=e=>{librarySearch=e.target.value;renderVideoLibrary();$('qtbLibSearch')?.focus()};
    $('qtbLibCleanup').onclick=async()=>{if(!confirm('Xóa metadata + output của tất cả job completed/failed/cancelled trong project hiện tại?'))return;const btn=$('qtbLibCleanup');btn.disabled=true;try{const r=await fetch('/api/video60/render-jobs/cleanup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({projectId,statuses:['completed','failed','cancelled']})});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Không dọn được job.');await loadVideoLibrary()}catch(e){alert(e.message)}finally{btn.disabled=false}};
    box.querySelectorAll('[data-track-job]').forEach(btn=>btn.onclick=()=>core()?.attachRenderJob?.(btn.dataset.trackJob));
    box.querySelectorAll('[data-quality-job]').forEach(btn=>btn.onclick=()=>window.dispatchEvent(new CustomEvent('qtb:quality-open',{detail:{jobId:btn.dataset.qualityJob}})));
    box.querySelectorAll('[data-cancel-job]').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{const r=await fetch(`/api/video60/render-job/${encodeURIComponent(btn.dataset.cancelJob)}/cancel`,{method:'POST'});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Không hủy được job.');await loadVideoLibrary();window.QTBCreatorComplete?.loadQueue?.()}catch(e){alert(e.message)}finally{btn.disabled=false}});
    box.querySelectorAll('[data-retry-job]').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{const r=await fetch(`/api/video60/render-job/${encodeURIComponent(btn.dataset.retryJob)}/retry`,{method:'POST'});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Không retry được job.');await loadVideoLibrary();window.QTBCreatorComplete?.loadQueue?.()}catch(e){alert(e.message)}finally{btn.disabled=false}});
    box.querySelectorAll('[data-duplicate-job]').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{const r=await fetch(`/api/video60/render-job/${encodeURIComponent(btn.dataset.duplicateJob)}/duplicate`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({})});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Không nhân bản được job.');await loadVideoLibrary();window.QTBCreatorComplete?.loadQueue?.()}catch(e){alert(e.message)}finally{btn.disabled=false}});
    box.querySelectorAll('[data-delete-job]').forEach(btn=>btn.onclick=async()=>{if(!confirm('Xóa job và output video này?'))return;btn.disabled=true;try{const r=await fetch(`/api/video60/render-job/${encodeURIComponent(btn.dataset.deleteJob)}`,{method:'DELETE'});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Không xóa được job.');await loadVideoLibrary()}catch(e){alert(e.message)}finally{btn.disabled=false}});
    box.querySelectorAll('[data-lib-priority]').forEach(sel=>sel.onchange=async()=>{try{const r=await fetch(`/api/video60/render-job/${encodeURIComponent(sel.dataset.libPriority)}/priority`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({priority:sel.value})});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Không đổi được priority.');await loadVideoLibrary();window.QTBCreatorComplete?.loadQueue?.()}catch(e){alert(e.message)}})
  }
  async function loadVideoLibrary(){clearTimeout(libraryRefreshTimer);try{const r=await fetch(`/api/video60/render-jobs?limit=30&projectId=${encodeURIComponent(projectId)}`,{cache:'no-store'});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Không đọc được Video Library.');videoJobs=Array.isArray(d.jobs)?d.jobs:[];libraryQueue=d.queue||null}catch(_){videoJobs=[];libraryQueue=null}renderVideoLibrary();if(videoJobs.some(j=>['queued','running'].includes(j.status)))libraryRefreshTimer=setTimeout(loadVideoLibrary,1800)}
  function renderAll(){renderTimeline();renderInspector();renderAssets();renderHistory();renderReview();renderQA();renderExports();renderBatch();renderVideoLibrary()}
  function initTabs(){document.querySelectorAll('.qtb-creator-tab').forEach(btn=>btn.onclick=()=>{document.querySelectorAll('.qtb-creator-tab').forEach(x=>x.classList.toggle('active',x===btn));document.querySelectorAll('.qtb-creator-panel').forEach(p=>p.classList.toggle('active',p.id===btn.dataset.target));if(btn.dataset.target==='qtbRuntimePanel')loadRuntime();if(btn.dataset.target==='qtbLibraryPanel')loadVideoLibrary();window.QTBCreatorSuite?.onTab?.(btn.dataset.target);renderAll()})}
  async function loadServerRecovery(){return window.QTBCreatorPersistence.attach({projectId,snapshot,restore,getName:()=>projectName,setName:name=>{projectName=String(name||'Creator Project').slice(0,120)},label:updateAutosaveLabel})}
  async function install(){if(!core())return setTimeout(install,80);loadHistory();initTabs();renderAll();renderWorkspaceTarget();loadRuntime();loadVideoLibrary();await loadServerRecovery();
    $('qtbUndo')?.addEventListener('click',async()=>{if(historyIndex>0){historyIndex--;await restore(history[historyIndex]);renderHistory();scheduleAutosave()}});
    $('qtbRedo')?.addEventListener('click',async()=>{if(historyIndex<history.length-1){historyIndex++;await restore(history[historyIndex]);renderHistory();scheduleAutosave()}});
    $('qtbSaveNow')?.addEventListener('click',()=>window.QTBCreatorPersistence.flush().catch(e=>updateAutosaveLabel(e.message)));$('qtbRefreshLibrary')?.addEventListener('click',loadVideoLibrary);window.addEventListener('qtb:creator-render-update',()=>loadVideoLibrary());
    setInterval(()=>{const fp=fingerprint();if(fp&&fp!==lastFingerprint){lastFingerprint=fp;renderTimeline();renderInspector();renderAssets();renderQA()}},700);
  }
  window.QTBCreatorUnified={flush:()=>window.QTBCreatorPersistence.flush(),beforeNavigate:()=>window.QTBCreatorPersistence.beforeNavigate(),projectId,quality,commit,renderAll,loadVideoLibrary,getExportPreset:()=>exportPreset,getProjectName:()=>projectName,getSelectedScene:()=>selectedScene,setSelectedScene:(value)=>{selectedScene=Math.max(0,Math.min(Math.max(0,scenes().length-1),Number(value)||0));renderAll();core()?.previewScene?.(selectedScene);return selectedScene;},setProjectName:name=>{projectName=String(name||'Creator Project').trim().slice(0,120)||'Creator Project';commit('project-rename');return projectName}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();
