(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const core = () => window.QTBCreatorCore || null;
  const unified = () => window.QTBCreatorUnified || null;
  const scenes = () => Array.isArray(core()?.state?.plan?.scenes) ? core().state.plan.scenes : [];
  const fmtBytes = n => Number(n || 0) >= 1024*1024*1024 ? `${(Number(n)/1024/1024/1024).toFixed(2)} GB` : Number(n || 0) >= 1024*1024 ? `${(Number(n)/1024/1024).toFixed(1)} MB` : `${Math.round(Number(n||0)/1024)} KB`;
  const clamp = (n,min,max,fallback) => Number.isFinite(Number(n)) ? Math.min(max,Math.max(min,Number(n))) : fallback;
  const voiceNames = {
    'vi-female-north':'Nữ miền Bắc','vi-female-south':'Nữ miền Nam','vi-girl-sweet':'Nữ trẻ / tươi sáng','vi-asmr':'Nữ nhẹ / ASMR',
    'vi-male-north':'Nam miền Bắc','vi-male-south':'Nam miền Nam','vi-narrator':'Narrator','ai-robot':'AI Robot'
  };
  for(const v of (window.QTBElevenVoices||[])) voiceNames['eleven:'+v.voice_id]=v.name+' · ElevenLabs';
  const defaults = () => ({
    version:4.6,
    voice:{mode:'source',voiceId:'vi-narrator',speed:1,volume:1,sourceVolume:.25,script:''},
    subtitles:{enabled:true,sync:'audio',mode:'standard',preset:'clean',position:'auto',smartPosition:true,fontFamily:'Arial',fontSize:20,marginV:96,outline:1,bold:true,customPosition:false,x:.5,y:.86},
    timeline:{snap:true},
  });

  let state = defaults();
  let assets = [];
  let assetsLoaded = false;
  let assetStats = {count:0,bytes:0};
  let assetLimits = {maxCount:240,maxBytes:12*1024*1024*1024};
  let assetSearch = '';
  let assetType = 'all';
  let pexelsResults = [];
  let pexelsBusy = false;
  let production = null;
  let productionBusy = false;
  let lastTimelineFp = '';
  let lastAssetFp = '';
  let draggingScene = -1;
  let activeTab = 'qtbTimelinePanel';

  const projectId = () => unified()?.projectId || '';
  const storageKey = () => `qtb_creator_suite_v450_${projectId() || 'unknown'}`;
  function loadLocal() {
    if(window.QTBCreatorPersistence)return;
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey()) || 'null');
      if (raw && typeof raw === 'object') state = mergeState(raw);
    } catch (_) {}
  }
  function mergeState(input) {
    const d = defaults();
    if (!input || typeof input !== 'object') return d;
    const mergedSub={...d.subtitles,...(input.subtitles||{})};
    if(Number(input.version||0)<4.6 && mergedSub.customPosition!==true && mergedSub.position==='bottom' && input.subtitles?.smartPosition==null){mergedSub.position='auto';mergedSub.smartPosition=true;}
    return {
      ...d,...input,version:4.6,
      voice:{...d.voice,...(input.voice||{})},
      subtitles:mergedSub,
      timeline:{...d.timeline,...(input.timeline||{})},
    };
  }
  function saveLocal(commitReason='') {
    try { if(!window.QTBCreatorPersistence)localStorage.setItem(storageKey(), JSON.stringify(state)); } catch (_) {}
    if (commitReason) unified()?.commit?.(commitReason);
  }
  function exportState() { return clone(state); }
  function importState(next) { state = mergeState(next); saveLocal(''); renderVoiceStudio(); renderProduction(); }
  function selectedSceneIndex() { return clamp(unified()?.getSelectedScene?.() ?? 0,0,Math.max(0,scenes().length-1),0); }
  function selectScene(index) { unified()?.setSelectedScene?.(index); }
  function assetById(id) { return assets.find(x => x.id === String(id || '')) || null; }
  function activeScene() { return scenes()[selectedSceneIndex()] || null; }
  function updateRolesAndDuration() {
    const list = scenes();
    list.forEach((scene,index) => { scene.sceneRole = index === 0 ? 'hook' : index === list.length - 1 ? 'ending' : 'body'; });
    if (core()?.state?.plan) core().state.plan.totalSeconds = Number(list.reduce((sum,s)=>sum+Math.max(.1,Number(s.end||0)-Number(s.start||0)),0).toFixed(3));
  }
  function commit(reason) { updateRolesAndDuration(); core()?.renderPlan?.(); unified()?.commit?.(reason); lastTimelineFp=''; lastAssetFp=''; renderTimeline(true); renderAssets(true); renderVoiceStudio(); }
  async function api(url, options={}) {
    const init={...options};
    if (init.json !== undefined) { init.method=init.method||'POST'; init.headers={...(init.headers||{}),'Content-Type':'application/json'}; init.body=JSON.stringify(init.json); delete init.json; }
    const response=await fetch(url,{cache:'no-store',...init});
    const data=await response.json().catch(()=>null);
    if(!response.ok||data?.success===false)throw new Error(data?.error||`HTTP ${response.status}`);
    return data||{success:true};
  }
  function msg(id,text,type='') { const el=$(id); if(!el)return; el.textContent=text||''; el.className=`v450-msg ${type}`; }

  // ---------------------------------------------------------------------------
  // v4.20 Asset Engine
  // ---------------------------------------------------------------------------
  async function loadAssets(force=false) {
    if (!projectId() || (assetsLoaded && !force)) return;
    try {
      const d=await api(`/api/video60/creator-assets?projectId=${encodeURIComponent(projectId())}`);
      assets=Array.isArray(d.assets)?d.assets:[]; assetStats=d.stats||{count:assets.length,bytes:0}; assetLimits=d.limits||assetLimits; assetsLoaded=true;
    } catch (e) { assets=[]; assetsLoaded=true; msg('v450AssetMsg',e.message,'bad'); }
    lastAssetFp=''; renderAssets(true);
  }
  async function uploadAssets(files) {
    const list=Array.from(files||[]).slice(0,20); if(!list.length)return;
    const fd=new FormData();fd.append('projectId',projectId());list.forEach(file=>fd.append('assets',file,file.name));
    msg('v450AssetMsg',`Đang lưu ${list.length} asset…`,'warn');
    try { unified()?.commit?.('asset-library');await unified()?.flush?.();const d=await api('/api/video60/creator-assets',{method:'POST',body:fd}); msg('v450AssetMsg',`Đã thêm ${d.assets?.length||0} asset${d.duplicates?` · bỏ qua ${d.duplicates} file trùng`:''}.`,'ok'); await loadAssets(true); }
    catch(e){msg('v450AssetMsg',e.message,'bad')}
  }
  function orientationForRatio() { const r=$('ratio')?.value||'9:16'; return r==='16:9'?'landscape':r==='1:1'?'square':'portrait'; }
  async function searchPexels() {
    const scene=activeScene(); const input=$('v450AssetQuery'); const q=String(input?.value||scene?.assetQuery||scene?.caption||'').trim();
    if(q.length<2)return msg('v450AssetMsg','Nhập từ khóa B-roll trước.','bad');
    pexelsBusy=true;renderAssets(true);msg('v450AssetMsg','Đang tìm B-roll trên Pexels…','warn');
    try { const d=await api(`/api/video60/creator-assets/search?q=${encodeURIComponent(q)}&kind=${encodeURIComponent($('v450RemoteKind')?.value||'video')}&orientation=${orientationForRatio()}`);pexelsResults=d.results||[];msg('v450AssetMsg',`Tìm thấy ${pexelsResults.length} kết quả cho “${q}”.`,'ok'); }
    catch(e){pexelsResults=[];msg('v450AssetMsg',e.message,'bad')}
    finally{pexelsBusy=false;renderAssets(true)}
  }
  async function importRemote(index) {
    const item=pexelsResults[index];if(!item)return;
    msg('v450AssetMsg',`Đang tải ${item.name} vào project…`,'warn');
    try { await api('/api/video60/creator-assets/import',{json:{projectId:projectId(),sourceUrl:item.sourceUrl,name:item.name,query:$('v450AssetQuery')?.value||''}});await loadAssets(true);msg('v450AssetMsg','Đã import asset Pexels.','ok'); }
    catch(e){msg('v450AssetMsg',e.message,'bad')}
  }
  function assignAssetToScene(index,id) {
    const scene=scenes()[Number(index)];if(!scene)return false;
    scene.assetId=String(id||'');scene.assetIndex=-1;scene.useMedia=false;
    scene.assetTransform={fit:'fill',zoom:1,anchorX:.5,anchorY:.5,...(scene.assetTransform||{})};
    selectScene(Number(index));commit('asset-library-assign');return true;
  }
  function unassignAssetFromScene(index) {
    const scene=scenes()[Number(index)];if(!scene)return false;
    delete scene.assetId;delete scene.assetTransform;scene.assetIndex=-1;scene.useMedia=false;
    selectScene(Number(index));commit('asset-library-unassign');return true;
  }
  function assignAsset(id) { return assignAssetToScene(selectedSceneIndex(),id); }
  function unassignAsset() { return unassignAssetFromScene(selectedSceneIndex()); }
  async function deleteAsset(id) {
    if(!confirm('Xóa asset này khỏi Asset Library?'))return;
    try { await api(`/api/video60/creator-assets/${encodeURIComponent(id)}?projectId=${encodeURIComponent(projectId())}`,{method:'DELETE'});await loadAssets(true);msg('v450AssetMsg','Đã xóa asset.','ok'); }
    catch(e){msg('v450AssetMsg',e.message,'bad')}
  }
  async function cleanupAssets() {
    const usedIds=[...new Set(scenes().map(s=>s.assetId).filter(Boolean))];
    if(!confirm(`Dọn các asset không dùng? Hiện có ${assets.length-usedIds.length} file có thể được kiểm tra/xóa.`))return;
    try { const d=await api('/api/video60/creator-assets/cleanup',{json:{projectId:projectId(),usedIds}});await loadAssets(true);msg('v450AssetMsg',`Đã dọn ${d.removed||0} asset không dùng.`,'ok'); }
    catch(e){msg('v450AssetMsg',e.message,'bad')}
  }
  function updateAssetTransform(field,value) {
    const scene=activeScene();if(!scene?.assetId)return;
    scene.assetTransform={fit:'fill',zoom:1,anchorX:.5,anchorY:.5,...(scene.assetTransform||{})};
    if(field==='fit')scene.assetTransform.fit=value; else scene.assetTransform[field]=Number(value);
    commit('asset-transform');
  }
  function anchorValue(code) { return ({tl:[0,0],tc:[.5,0],tr:[1,0],ml:[0,.5],mc:[.5,.5],mr:[1,.5],bl:[0,1],bc:[.5,1],br:[1,1]})[code]||[.5,.5]; }
  function currentAnchor(scene){const t=scene?.assetTransform||{};const x=Number(t.anchorX??.5),y=Number(t.anchorY??.5);const key=(v)=>v<.25?0:v>.75?1:.5;return `${key(x)},${key(y)}`}
  function renderAssetInspector(scene,record) {
    if(!scene)return '<div class="v450-note">Chọn một scene trong Timeline trước.</div>';
    const t={fit:'fill',zoom:1,anchorX:.5,anchorY:.5,...(scene.assetTransform||{})};
    const preview=record?`<div class="v450-crop-preview">${String(record.mime||'').startsWith('video/')?`<video src="${esc(record.fileUrl)}" muted loop playsinline autoplay style="object-fit:${t.fit==='fit'?'contain':'cover'};transform:scale(${t.zoom});transform-origin:${t.anchorX*100}% ${t.anchorY*100}%"></video>`:`<img src="${esc(record.fileUrl)}" style="object-fit:${t.fit==='fit'?'contain':'cover'};transform:scale(${t.zoom});transform-origin:${t.anchorX*100}% ${t.anchorY*100}%">`}</div>`:'<div class="v450-note">Scene đang dùng video nguồn. Chọn asset bên trái để thay B-roll.</div>';
    const anchor=currentAnchor(scene);
    return `${preview}<div class="v450-toolbar"><button class="v60-btn" id="v450UnassignAsset" ${record?'':'disabled'}>Dùng video nguồn</button></div><div class="v450-grid-2"><label class="v450-field"><span>Fit / Fill</span><select id="v450AssetFit" ${record?'':'disabled'}><option value="fill" ${t.fit==='fill'?'selected':''}>Fill · phủ khung</option><option value="fit" ${t.fit==='fit'?'selected':''}>Fit · giữ đủ hình</option></select></label><label class="v450-field"><span>Zoom ${Number(t.zoom).toFixed(2)}×</span><input id="v450AssetZoom" ${record?'':'disabled'} type="range" min="0.8" max="1.6" step="0.05" value="${Number(t.zoom)}"></label></div><div class="v450-field" style="margin-top:8px"><span>Điểm neo crop</span><div class="v450-anchor-grid">${['tl','tc','tr','ml','mc','mr','bl','bc','br'].map(code=>{const [x,y]=anchorValue(code);return `<button data-anchor="${code}" class="${anchor===`${x},${y}`?'active':''}" type="button">•</button>`}).join('')}</div></div>`;
  }
  function renderAssets(force=false) {
    const box=$('qtbAssets');if(!box)return;
    if(!assetsLoaded){box.innerHTML='<div class="v450-note">Đang tải Asset Library…</div>';loadAssets();return}
    if(document.activeElement?.closest?.('#qtbAssetsPanel')&&!force)return;
    const scene=activeScene();const assigned=assetById(scene?.assetId);
    const fp=JSON.stringify({ids:assets.map(a=>[a.id,a.updatedAt]),scene:selectedSceneIndex(),assetId:scene?.assetId,t:scene?.assetTransform,search:assetSearch,type:assetType,remote:pexelsResults.map(x=>x.id),busy:pexelsBusy});
    if(!force&&fp===lastAssetFp)return;lastAssetFp=fp;
    const needle=assetSearch.trim().toLowerCase();const filtered=assets.filter(a=>(assetType==='all'||String(a.mime||'').startsWith(`${assetType}/`))&&(!needle||`${a.name} ${(a.tags||[]).join(' ')}`.toLowerCase().includes(needle)));
    box.innerHTML=`<div class="v450-head"><div><b>AI Asset Engine · v4.20</b><span>Asset lưu theo project, chống trùng SHA-256, thumbnail, Pexels search/import, smart crop và gán riêng từng scene.</span></div><div class="v450-kpis"><div class="v450-kpi"><b>${assetStats.count||0}</b><span>ASSETS</span></div><div class="v450-kpi"><b>${fmtBytes(assetStats.bytes||0)}</b><span>DUNG LƯỢNG</span></div></div></div><div class="v450-asset-query"><span>AI query cảnh ${selectedSceneIndex()+1}</span><code>${esc(scene?.assetQuery||'Chưa có assetQuery từ AI Director')}</code></div><div class="v450-toolbar"><label class="v60-btn">＋ Upload asset<input id="v450AssetUpload" type="file" accept="image/*,video/*" multiple hidden></label><input id="v450AssetSearch" placeholder="Tìm asset trong project…" value="${esc(assetSearch)}"><select id="v450AssetType"><option value="all">Tất cả</option><option value="video">Video</option><option value="image">Ảnh</option></select><button class="v60-btn" id="v450AssetReload">↻ Reload</button><button class="v60-btn danger" id="v450AssetCleanup">Dọn không dùng</button></div><div class="v450-assets-layout"><main><div class="v450-assets-grid">${filtered.length?filtered.map(a=>`<article class="v450-asset ${scene?.assetId===a.id?'selected':''}"><div class="v450-asset-media">${a.thumbUrl?`<img src="${esc(a.thumbUrl)}" alt="">`:'<span>MEDIA</span>'}</div><div class="v450-asset-body"><b>${esc(a.name)}</b><span>${esc(a.mime||'media')} · ${fmtBytes(a.size)}${a.duration?` · ${Number(a.duration).toFixed(1)}s`:''}</span><div class="v450-asset-actions"><button class="qtb-mini-btn" data-asset-assign="${a.id}">Gán cảnh ${selectedSceneIndex()+1}</button><button class="qtb-mini-btn danger" data-asset-delete="${a.id}">Xóa</button></div></div></article>`).join(''):'<div class="v450-note">Chưa có asset phù hợp. Upload file hoặc tìm Pexels bên dưới.</div>'}</div><div class="v450-card" style="margin-top:10px"><h4>Tìm B-roll Pexels bằng gợi ý của AI Director</h4><div class="v450-toolbar"><input id="v450AssetQuery" value="${esc(scene?.assetQuery||scene?.caption||'')}" placeholder="technology newsroom, healthy food…"><select id="v450RemoteKind"><option value="video">Video</option><option value="photo">Ảnh</option></select><button class="v60-btn primary" id="v450PexelsSearch" ${pexelsBusy?'disabled':''}>${pexelsBusy?'Đang tìm…':'Tìm Pexels'}</button></div><div class="v450-remote-grid">${pexelsResults.map((r,i)=>`<div class="v450-remote"><img src="${esc(r.thumbUrl)}" alt=""><div><b>${esc(r.name)}</b><span>${esc(r.author||'Pexels')}</span><div class="v450-asset-actions"><button class="qtb-mini-btn" data-remote-import="${i}">Import</button></div></div></div>`).join('')}</div></div></main><aside class="v450-card"><h4>Smart Crop · Cảnh ${selectedSceneIndex()+1}</h4>${renderAssetInspector(scene,assigned)}</aside></div><div class="v450-msg" id="v450AssetMsg"></div>`;
    $('v450AssetType').value=assetType;$('v450AssetUpload').onchange=e=>uploadAssets(e.target.files);$('v450AssetSearch').oninput=e=>{assetSearch=e.target.value;lastAssetFp='';renderAssets(true);$('v450AssetSearch')?.focus()};$('v450AssetType').onchange=e=>{assetType=e.target.value;renderAssets(true)};$('v450AssetReload').onclick=()=>loadAssets(true);$('v450AssetCleanup').onclick=cleanupAssets;$('v450PexelsSearch').onclick=searchPexels;
    box.querySelectorAll('[data-asset-assign]').forEach(btn=>btn.onclick=()=>assignAsset(btn.dataset.assetAssign));box.querySelectorAll('[data-asset-delete]').forEach(btn=>btn.onclick=()=>deleteAsset(btn.dataset.assetDelete));box.querySelectorAll('[data-remote-import]').forEach(btn=>btn.onclick=()=>importRemote(Number(btn.dataset.remoteImport)));
    $('v450UnassignAsset')?.addEventListener('click',unassignAsset);$('v450AssetFit')?.addEventListener('change',e=>updateAssetTransform('fit',e.target.value));$('v450AssetZoom')?.addEventListener('change',e=>updateAssetTransform('zoom',e.target.value));box.querySelectorAll('[data-anchor]').forEach(btn=>btn.onclick=()=>{const [x,y]=anchorValue(btn.dataset.anchor);const sc=activeScene();if(!sc?.assetId)return;sc.assetTransform={fit:'fill',zoom:1,...(sc.assetTransform||{}),anchorX:x,anchorY:y};commit('asset-anchor')});
  }

  // ---------------------------------------------------------------------------
  // v4.30 Timeline Editor
  // ---------------------------------------------------------------------------
  function outputDuration() { return scenes().reduce((sum,s)=>sum+Math.max(.1,Number(s.end||0)-Number(s.start||0)),0); }
  function splitScene(index) {
    const list=scenes(),s=list[index];if(!s)return;const dur=Number(s.end)-Number(s.start);if(dur<1.6)return alert('Scene quá ngắn để split.');const mid=Number(s.start)+dur/2;const a=clone(s),b=clone(s);a.end=mid;b.start=mid;b.caption=b.caption||a.caption;b.id=`${s.id||'scene'}-b-${Date.now()}`;list.splice(index,1,a,b);selectScene(index+1);commit('timeline-split');
  }
  function duplicateScene(index) { const list=scenes(),s=list[index];if(!s)return;const copy=clone(s);copy.id=`${s.id||'scene'}-copy-${Date.now()}`;list.splice(index+1,0,copy);selectScene(index+1);commit('timeline-duplicate'); }
  function deleteScene(index) { const list=scenes();if(list.length<=1)return alert('Storyboard phải còn ít nhất 1 scene.');if(!confirm(`Xóa cảnh ${index+1}?`))return;list.splice(index,1);selectScene(Math.min(index,list.length-1));commit('timeline-delete'); }
  function moveScene(from,to) { const list=scenes();if(from===to||from<0||to<0||from>=list.length||to>=list.length)return;const [item]=list.splice(from,1);list.splice(to,0,item);selectScene(to);commit('timeline-drag-reorder'); }
  function renderTimeline(force=false) {
    const box=$('qtbTimeline');if(!box)return;const list=scenes();if(!list.length){box.innerHTML='<div class="v450-note">Tạo Storyboard AI trước để Timeline Pro xuất hiện.</div>';return}
    if(document.activeElement?.closest?.('#qtbTimelinePanel')&&!force)return;
    const fp=JSON.stringify(list.map(s=>[s.start,s.end,s.caption,s.assetId,s.transition,s.cameraMove]));if(!force&&fp===lastTimelineFp)return;lastTimelineFp=fp;
    const selected=selectedSceneIndex(),total=outputDuration();
    box.innerHTML=`<div class="v450-head"><div><b>Timeline Editor · v4.30</b><span>Drag reorder · split · duplicate · delete · trim nguồn · playhead preview. Thay đổi chỉ chạm storyboard hiện tại.</span></div><div class="v450-kpis"><div class="v450-kpi"><b>${list.length}</b><span>SCENES</span></div><div class="v450-kpi"><b>${total.toFixed(1)}s</b><span>OUTPUT</span></div></div></div><div class="v450-playhead"><span>▶</span><input id="v450Playhead" type="range" min="0" max="${Math.max(.1,total)}" step="0.05" value="0"><code id="v450PlayheadTime">0.0s</code></div><div class="v450-timeline-shell"><div class="v450-timeline-track">${list.map((s,i)=>{const dur=Math.max(.1,Number(s.end)-Number(s.start));const asset=assetById(s.assetId);return `<article class="v450-timeline-clip ${i===selected?'active':''}" draggable="true" data-timeline-scene="${i}"><h4><span>Cảnh ${i+1} · ${esc(s.sceneRole||'body')}</span><span>${dur.toFixed(1)}s</span></h4><div class="bar"><i style="width:${Math.min(100,Math.max(6,dur/Math.max(1,total)*100))}%"></i></div><p>${esc(s.caption||s.reason||'Chưa có caption')}</p><small>Nguồn ${Number(s.start).toFixed(1)} → ${Number(s.end).toFixed(1)}s · ${esc(s.transition||'cut')}</small>${asset?`<div class="v450-scene-asset-pill">◫ ${esc(asset.name)}</div>`:''}<div class="v450-timeline-actions"><button class="qtb-mini-btn" data-timeline-act="preview">▶</button><button class="qtb-mini-btn" data-timeline-act="split">Split</button><button class="qtb-mini-btn" data-timeline-act="dup">Copy</button><button class="qtb-mini-btn danger" data-timeline-act="delete">Xóa</button></div></article>`}).join('')}</div></div><div class="v450-card" style="margin-top:10px"><h4>Trim cảnh ${selected+1}</h4><div class="v450-trim"><label class="v450-field"><span>Source start</span><input id="v450TrimStart" type="number" min="0" step="0.05" value="${Number(list[selected].start||0).toFixed(2)}"></label><label class="v450-field"><span>Source end</span><input id="v450TrimEnd" type="number" min="0.1" step="0.05" value="${Number(list[selected].end||0).toFixed(2)}"></label><label class="v450-field"><span>Duration</span><input id="v450TrimDuration" type="number" min="0.8" step="0.05" value="${Math.max(.1,Number(list[selected].end)-Number(list[selected].start)).toFixed(2)}"></label></div></div>`;
    box.querySelectorAll('[data-timeline-scene]').forEach(card=>{
      const index=Number(card.dataset.timelineScene);card.onclick=e=>{if(e.target.closest('button'))return;selectScene(index)};
      card.ondragstart=()=>{draggingScene=index;card.classList.add('dragging')};card.ondragend=()=>{draggingScene=-1;card.classList.remove('dragging')};card.ondragover=e=>e.preventDefault();card.ondrop=e=>{e.preventDefault();if(draggingScene>=0)moveScene(draggingScene,index)};
      card.querySelector('[data-timeline-act="preview"]').onclick=()=>{selectScene(index);core()?.previewScene?.(index)};card.querySelector('[data-timeline-act="split"]').onclick=()=>splitScene(index);card.querySelector('[data-timeline-act="dup"]').onclick=()=>duplicateScene(index);card.querySelector('[data-timeline-act="delete"]').onclick=()=>deleteScene(index);
    });
    $('v450TrimStart').onchange=e=>{const s=list[selected];s.start=Math.max(0,Number(e.target.value)||0);if(s.end<=s.start)s.end=s.start+.8;commit('timeline-trim')};$('v450TrimEnd').onchange=e=>{const s=list[selected];s.end=Math.max(Number(s.start)+.8,Number(e.target.value)||Number(s.start)+.8);commit('timeline-trim')};$('v450TrimDuration').onchange=e=>{const s=list[selected];s.end=Number(s.start)+Math.max(.8,Number(e.target.value)||.8);commit('timeline-duration')};
    $('v450Playhead').oninput=e=>{const t=Number(e.target.value||0);$('v450PlayheadTime').textContent=`${t.toFixed(1)}s`;let cursor=0,idx=0,local=0;for(let i=0;i<list.length;i++){const d=Math.max(.1,Number(list[i].end)-Number(list[i].start));if(t<=cursor+d||i===list.length-1){idx=i;local=Math.max(0,t-cursor);break}cursor+=d}selectScene(idx);const preview=$('sourcePreview');if(preview){preview.currentTime=Math.max(0,Number(list[idx].start||0)+local);preview.play().catch(()=>{})}};
  }

  // ---------------------------------------------------------------------------
  // v4.40 Voice + Subtitle Studio
  // ---------------------------------------------------------------------------
  function captionSrt() { let t=0;const rows=[];scenes().forEach((s,i)=>{const d=Math.max(.1,Number(s.end)-Number(s.start));const time=x=>{let ms=Math.round(x*1000),h=Math.floor(ms/3600000);ms%=3600000;let m=Math.floor(ms/60000);ms%=60000;let sec=Math.floor(ms/1000),r=ms%1000;return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')},${String(r).padStart(3,'0')}`};if(String(s.caption||'').trim())rows.push(`${i+1}\n${time(t)} --> ${time(t+d)}\n${String(s.caption).replace(/\r?\n/g,' ')}`);t+=d});return rows.join('\n\n')+'\n'; }
  function downloadText(name,text,type='text/plain') { const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),500); }
  function defaultScript() { return scenes().map(s=>s.voiceText||s.narration||s.caption||'').filter(Boolean).join(' '); }
  async function previewVoice() {
    const text=String($('v450VoicePreviewText')?.value||state.voice.script||defaultScript()).trim().slice(0,240);if(!text)return msg('v450VoiceMsg','Chưa có lời để nghe thử.','bad');
    const btn=$('v450VoicePreviewBtn');if(btn)btn.disabled=true;msg('v450VoiceMsg','Đang tạo preview giọng thật…','warn');
    try { const d=await api('/api/video60/creator-voice-preview',{json:{text,voiceId:state.voice.voiceId,speed:state.voice.speed}});const audio=$('v450VoiceAudio');audio.src=d.url;audio.hidden=false;await audio.play().catch(()=>{});msg('v450VoiceMsg',`Preview ${d.provider||'TTS'} sẵn sàng.`,'ok'); }
    catch(e){msg('v450VoiceMsg',e.message,'bad')}finally{if(btn)btn.disabled=false}
  }
  function updateVoiceFromUi() {
    state.voice.mode=$('v450VoiceMode')?.value||'source';state.voice.voiceId=$('v450VoiceId')?.value||'vi-narrator';state.voice.speed=clamp($('v450VoiceSpeed')?.value,.7,1.4,1);state.voice.volume=clamp($('v450VoiceVolume')?.value,.1,2,1);state.voice.sourceVolume=clamp($('v450SourceVolume')?.value,0,1.5,.25);state.voice.script=$('v450VoiceScript')?.value||'';saveLocal('voice-studio');
  }
  function updateSubtitleFromUi() {
    state.subtitles.sync=$('v450SubtitleSync')?.value||'audio';state.subtitles.fontFamily=$('v450SubtitleFont')?.value||'Arial';state.subtitles.enabled=Boolean($('v450SubtitleEnabled')?.checked);state.subtitles.mode=$('v450SubtitleMode')?.value||'standard';state.subtitles.preset=$('v450SubtitlePreset')?.value||'clean';state.subtitles.position=$('v450SubtitlePosition')?.value||'auto';state.subtitles.smartPosition=state.subtitles.position==='auto';state.subtitles.fontSize=clamp($('v450SubtitleSize')?.value,12,72,20);state.subtitles.marginV=clamp($('v450SubtitleMargin')?.value,20,260,70);state.subtitles.outline=clamp($('v450SubtitleOutline')?.value,0,6,1);saveLocal('subtitle-studio');
  }
  function renderVoiceStudio() {
    const box=$('qtbVoiceStudio');if(!box)return;const voice=state.voice,sub=state.subtitles;let cursor=0;
    box.innerHTML=`<div class="v450-head"><div><b>Voice + Subtitle Studio · v4.40</b><span>Preview giọng thật · source/TTS/mix · chỉnh caption từng scene · subtitle standard/karaoke và export SRT.</span></div></div><div class="v450-grid-2"><section class="v450-card"><h4>Voiceover</h4><div class="v450-grid-2"><label class="v450-field"><span>Chế độ audio</span><select id="v450VoiceMode"><option value="source">Giữ audio video nguồn</option><option value="tts">Thay bằng TTS</option><option value="mix">Mix source + TTS</option></select></label><label class="v450-field"><span>Giọng</span><select id="v450VoiceId">${[['vi','Tiếng Việt'],['en','English'],['zh','Chinese'],['common','Chung · chưa phân loại']].map(([lang,label])=>{const opts=Object.entries(voiceNames).filter(([id])=>{if(!id.startsWith('eleven:'))return lang==='vi';const item=(window.QTBElevenVoices||[]).find(v=>'eleven:'+v.voice_id===id);return (item?.language||'common')===lang}).map(([id,name])=>`<option value="${esc(id)}" ${voice.voiceId===id?'selected':''}>${esc(name)}</option>`).join('');return opts?`<optgroup label="${label}">${opts}</optgroup>`:''}).join('')}</select></label></div><div class="v450-grid-3" style="margin-top:8px"><label class="v450-field"><span>Tốc độ ${Number(voice.speed).toFixed(2)}×</span><input id="v450VoiceSpeed" type="range" min="0.7" max="1.4" step="0.05" value="${Number(voice.speed)}"></label><label class="v450-field"><span>Voice volume</span><input id="v450VoiceVolume" type="number" min="0.1" max="2" step="0.05" value="${Number(voice.volume)}"></label><label class="v450-field"><span>Source volume (mix)</span><input id="v450SourceVolume" type="number" min="0" max="1.5" step="0.05" value="${Number(voice.sourceVolume)}"></label></div><label class="v450-field" style="margin-top:8px"><span>Script TTS · để trống = dùng caption/narration của storyboard</span><textarea id="v450VoiceScript" placeholder="Lời thuyết minh…">${esc(voice.script||'')}</textarea></label><div class="v450-toolbar"><input id="v450VoicePreviewText" value="${esc((voice.script||defaultScript()).slice(0,180))}" placeholder="Đoạn nghe thử"><button class="v60-btn primary" id="v450VoicePreviewBtn">▶ Nghe thử</button></div><audio class="v450-audio-preview" id="v450VoiceAudio" controls hidden></audio><div class="v450-msg" id="v450VoiceMsg"></div></section><section class="v450-card"><h4>Subtitle style</h4><label class="v450-switch"><input id="v450SubtitleEnabled" type="checkbox" ${sub.enabled!==false?'checked':''}> Burn subtitle vào video final</label><div class="v450-grid-2" style="margin-top:8px"><label class="v450-field"><span>Căn thời gian</span><select id="v450SubtitleSync"><option value="audio">Theo âm thanh thực tế</option><option value="scene">Theo cảnh</option><option value="manual">Tự chỉnh từng dòng và mốc thời gian</option></select></label><label class="v450-field"><span>Mode</span><select id="v450SubtitleMode"><option value="standard">Standard</option><option value="karaoke">Karaoke theo mốc từng từ</option></select></label><label class="v450-field"><span>Preset</span><select id="v450SubtitlePreset"><option value="clean">Clean</option><option value="headline">Headline</option><option value="viral">Viral</option><option value="karaoke">Karaoke</option></select></label><label class="v450-field"><span>Position</span><select id="v450SubtitlePosition"><option value="auto">Auto · tránh chủ thể</option><option value="bottom">Bottom</option><option value="center">Center</option><option value="top">Top</option></select></label><label class="v450-field"><span>Font size</span><input id="v450SubtitleSize" type="number" min="12" max="72" value="${Number(sub.fontSize)}"></label><label class="v450-field"><span>Margin V</span><input id="v450SubtitleMargin" type="number" min="20" max="260" value="${Number(sub.marginV)}"></label><label class="v450-field"><span>Outline</span><input id="v450SubtitleOutline" type="number" min="0" max="6" step=".5" value="${Number(sub.outline)}"></label></div><label class="v450-field"><span>Font chữ</span><select id="v450SubtitleFont"><option value="Arial">Arial</option><option value="Verdana">Verdana</option><option value="Times New Roman">Times New Roman</option></select></label><div class="v450-toolbar"><button class="v60-btn" id="v450ExportSrt">↓ SRT nháp theo cảnh</button><button class="v60-btn" id="v450FillVoiceScript">Lấy caption làm script</button></div><div class="v450-note">Auto position: trước khi render, V4 chọn top/bottom theo vùng chủ thể để giảm che mặt/vật thể. Theo âm thanh: nhận dạng lời nói khi dựng, có thể phát sinh phí dịch vụ. Nội dung phụ đề lấy từ tiếng được nhận dạng; khi trộn tiếng, ưu tiên giọng đọc thêm. SRT đồng bộ tải ở kết quả sau khi dựng. Nếu chỉ có mốc câu, hiển thị cả câu. Chế độ theo cảnh giữ chữ bạn nhập.</div></section></div><section class="v450-card" style="margin-top:10px"><h4>Subtitle Editor · ${scenes().length} scenes</h4><div class="v450-caption-list">${scenes().map((s,i)=>{const d=Math.max(.1,Number(s.end)-Number(s.start));const start=cursor;cursor+=d;return `<div class="v450-caption-row"><b>#${i+1}</b><input data-caption-edit="${i}" value="${esc(s.caption||'')}" maxlength="220"><span>${start.toFixed(1)}–${cursor.toFixed(1)}s</span></div>`}).join('')}</div></section>`;
    $('v450VoiceMode').value=voice.mode;$('v450SubtitleSync').value=sub.sync||'audio';$('v450SubtitleFont').value=sub.fontFamily||'Arial';$('v450SubtitleMode').value=sub.mode;$('v450SubtitlePreset').value=sub.preset;$('v450SubtitlePosition').value=sub.position;
    ['v450VoiceMode','v450VoiceId','v450VoiceSpeed','v450VoiceVolume','v450SourceVolume','v450VoiceScript'].forEach(id=>$(id)?.addEventListener('change',()=>{updateVoiceFromUi();renderVoiceStudio()}));['v450SubtitleFont','v450SubtitleSync','v450SubtitleEnabled','v450SubtitleMode','v450SubtitlePreset','v450SubtitlePosition','v450SubtitleSize','v450SubtitleMargin','v450SubtitleOutline'].forEach(id=>$(id)?.addEventListener('change',()=>{updateSubtitleFromUi();renderVoiceStudio()}));
    $('v450VoicePreviewBtn').onclick=previewVoice;$('v450ExportSrt').onclick=()=>{try{downloadText('qtb-captions.srt',state.subtitles.sync==='manual'?window.QTBSubtitleCues.srt(state.subtitles.cues||[],scenes().reduce((n,s)=>n+Math.max(.8,s.end-s.start),0)):captionSrt(),'application/x-subrip')}catch(e){alert(e.message)}};$('v450FillVoiceScript').onclick=()=>{state.voice.script=defaultScript();saveLocal('voice-script-fill');renderVoiceStudio()};box.querySelectorAll('[data-caption-edit]').forEach(input=>input.onchange=()=>{const s=scenes()[Number(input.dataset.captionEdit)];if(!s)return;s.caption=input.value;commit('subtitle-edit')});
  }

  // ---------------------------------------------------------------------------
  // v4.50 Production controls / health
  // ---------------------------------------------------------------------------
  async function loadProduction() {
    if(productionBusy||!projectId())return;productionBusy=true;renderProduction();
    try { production=await api(`/api/video60/production-health?projectId=${encodeURIComponent(projectId())}`); }
    catch(e){production={success:false,healthy:false,warnings:[e.message]}}finally{productionBusy=false;renderProduction()}
  }
  async function cleanupProduction() {
    if(!confirm('Dọn render job đã kết thúc quá 24 giờ và asset không dùng của project hiện tại?'))return;
    try { const used=[...new Set(scenes().map(s=>s.assetId).filter(Boolean))];const [jobs,assetResult]=await Promise.all([api('/api/video60/render-jobs/cleanup',{json:{projectId:projectId(),statuses:['completed','failed','cancelled'],olderThanHours:24}}),api('/api/video60/creator-assets/cleanup',{json:{projectId:projectId(),usedIds:used}})]);await loadAssets(true);await loadProduction();msg('v450ProductionMsg',`Đã dọn ${jobs.removed||0} render job + ${assetResult.removed||0} asset.`,'ok'); }
    catch(e){msg('v450ProductionMsg',e.message,'bad')}
  }
  function renderProduction() {
    const box=$('qtbProduction');if(!box)return;if(productionBusy&&!production){box.innerHTML='<div class="v450-note">Đang đọc production health…</div>';return}const d=production;
    if(!d){box.innerHTML='<div class="v450-note">Mở tab Production để đọc trạng thái worker/storage.</div>';return}
    const q=d.queue||{},sys=d.system||{},obj=d.objectStorage||{};const items=[['Queue',`${q.active||0}/${q.concurrency||1}`,`${q.queued||0}/${q.maxQueue||d.limits?.queue||'—'} chờ`,Number(q.queued||0)<Number(q.maxQueue||999)],['Asset',`${d.assets?.count||0}`,`${fmtBytes(d.assets?.bytes||0)} / ${fmtBytes(d.limits?.assetBytes||0)}`,Number(d.assets?.count||0)<Number(d.limits?.assetCount||999)],['Disk',fmtBytes(sys.diskFreeBytes||0),'free',!sys.diskFreeBytes||sys.diskFreeBytes>3*1024*1024*1024],['Storage',obj.driver||'local',obj.ready?'ready':'thiếu config',obj.ready!==false]];
    box.innerHTML=`<div class="v450-head"><div><b>Production Control · v4.50</b><span>Queue guard · storage budget · resource health · retention cleanup. Không cần terminal để biết worker có an toàn để chạy hay không.</span></div><button class="v60-btn" id="v450ProductionRefresh">↻ Refresh</button></div><div class="v450-health-grid">${items.map(([name,value,desc,ok])=>`<div class="v450-health ${ok?'ok':'warn'}"><span>${esc(name)}</span><b>${esc(value)}</b><span>${esc(desc)}</span></div>`).join('')}</div>${(d.warnings||[]).length?`<div class="v450-warning-list">${d.warnings.map(w=>`<div class="v450-warning">⚠ ${esc(w)}</div>`).join('')}</div>`:'<div class="v450-note" style="margin-top:9px">Không có cảnh báo production hiện tại.</div>'}<div class="v450-grid-2" style="margin-top:10px"><section class="v450-card"><h4>Runtime budget</h4><div class="v450-production-meta">CPU: ${Number(sys.cpus||0)} cores\nLoad 1m: ${Number(sys.load1||0).toFixed(2)}\nRAM free: ${fmtBytes(sys.freeMemory||0)} / ${fmtBytes(sys.totalMemory||0)}\nProcess RSS: ${fmtBytes(sys.rss||0)}\nQueue concurrency: ${q.concurrency||1}/${q.maxConcurrency||1}\nRecovered workers: ${q.recovered||0}</div></section><section class="v450-card"><h4>Retention & cleanup</h4><div class="v450-note">Cleanup chỉ xóa render job đã kết thúc quá 24h và asset không còn scene nào sử dụng. Job đang queue/running không bị đụng.</div><div class="v450-toolbar"><button class="v60-btn danger" id="v450ProductionCleanup">Dọn an toàn</button></div><div class="v450-msg" id="v450ProductionMsg"></div></section></div>`;
    $('v450ProductionRefresh').onclick=loadProduction;$('v450ProductionCleanup').onclick=cleanupProduction;
  }

  function onTab(tab) {
    activeTab=tab||activeTab;
    if(tab==='qtbAssetsPanel')loadAssets();
    if(tab==='qtbTimelinePanel')renderTimeline(true);
    if(tab==='qtbVoicePanel')renderVoiceStudio();
    if(tab==='qtbProductionPanel')loadProduction();
  }
  function install() {
    if(!core()||!unified())return setTimeout(install,80);
    loadLocal();
    window.QTBCreatorSuite={setSubtitleCues(cues){state.subtitles.cues=cues;state.subtitles.sync='manual';state.subtitles.enabled=true;saveLocal('manual-captions');renderVoiceStudio()},setMusicVolume(value){if(state.music)state.music.volume=Math.max(0,Math.min(1,Number(value)||0));saveLocal('music-volume')},exportState,importState,renderTimeline,renderAssets,renderVoiceStudio,renderProduction,onTab,loadAssets,loadProduction,assetById,getAssets:()=>clone(assets),assignAssetToScene,unassignAssetFromScene};
    loadAssets();renderTimeline(true);renderVoiceStudio();
    document.querySelectorAll('.qtb-creator-tab').forEach(btn=>btn.addEventListener('click',()=>onTab(btn.dataset.target)));
    window.addEventListener('qtb:creator-core-ready',()=>{lastTimelineFp='';lastAssetFp='';renderTimeline(true);renderAssets(true)});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();
