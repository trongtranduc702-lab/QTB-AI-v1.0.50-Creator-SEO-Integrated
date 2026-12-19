(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const core = () => window.QTBCreatorCore || null;
  const unified = () => window.QTBCreatorUnified || null;
  const suite = () => window.QTBCreatorSuite || null;
  const scenes = () => Array.isArray(core()?.state?.plan?.scenes) ? core().state.plan.scenes : [];
  const clamp = (n,min,max,fallback) => Number.isFinite(Number(n)) ? Math.min(max,Math.max(min,Number(n))) : fallback;
  const cameras = ['static','push_in','pull_out','pan_left','pan_right','tilt_up','tilt_down','tracking','parallax','handheld','whip_left','whip_right','crash_zoom'];
  const transitions = ['cut','fade','slide_left','slide_right','zoom','whip'];
  const cameraNames = {static:'Đứng yên',push_in:'Tiến gần',pull_out:'Lùi xa',pan_left:'Pan trái',pan_right:'Pan phải',tilt_up:'Ngước lên',tilt_down:'Hạ xuống',tracking:'Bám giả lập',parallax:'Chiều sâu giả lập',handheld:'Rung tay nhẹ',whip_left:'Whip trái',whip_right:'Whip phải',crash_zoom:'Crash zoom'};
  const voiceNames = {'vi-female-north':'Nữ miền Bắc','vi-female-south':'Nữ miền Nam','vi-girl-sweet':'Nữ trẻ / tươi sáng','vi-asmr':'Nữ nhẹ / ASMR','vi-male-north':'Nam miền Bắc','vi-male-south':'Nam miền Nam','vi-narrator':'Narrator','ai-robot':'AI Robot'};
  for(const v of (window.QTBElevenVoices||[]))voiceNames['eleven:'+v.voice_id]=v.name+' · ElevenLabs';
  const subtitleFonts = ['Arial','Segoe UI','Georgia','DejaVu Sans','Liberation Sans'];
  let installed = false;
  let lastFp = '';
  let regenerating = false;
  let messageText = '';
  let messageType = '';
  let renderTimer = 0;
  let activeLayer = 'subtitle';
  let showSafeZone = true;
  let timelineScale = 64;
  let timelineTime = 0;
  let timelinePlaying = false;
  let timelineRaf = 0;
  let timelineClock = 0;
  let timelinePreviewEnd = null;
  let timelineSnap = true;
  let timelineDragIndex = -1;
  let waveformPromise = null;
  let waveformBuffer = null;
  let markerSeq = 0;

  function selectedIndex(){ return Math.max(0,Math.min(Math.max(0,scenes().length-1),Number(unified()?.getSelectedScene?.()||0))); }
  function selectedScene(){ return scenes()[selectedIndex()] || null; }
  function effectFromCamera(x){ return x==='push_in'?'zoom_in':x==='pull_out'?'zoom_out':x==='crash_zoom'?'punch':/^(pan_|tilt_|tracking|parallax)/.test(String(x||''))?'pan':'none'; }
  function suiteState(){ return suite()?.exportState?.() || {voice:{mode:'source',voiceId:'vi-narrator',speed:1},subtitles:{enabled:true,preset:'clean',position:'auto',smartPosition:true,mode:'standard',fontFamily:'Arial',fontSize:20,customPosition:false,x:.5,y:.88}}; }
  function ratioClass(){ const r=$('ratio')?.value||'9:16'; return r==='16:9'?'r169':r==='1:1'?'r11':r==='4:5'?'r45':''; }
  function setMessage(text,type=''){ messageText=String(text||'');messageType=type;const el=$('v1000AiMsg');if(el){el.textContent=messageText;el.className=`v1000-ai-msg ${messageType}`.trim();} }
  function switchTab(target){ const btn=document.querySelector(`.qtb-creator-tab[data-target="${target}"]`); if(btn)btn.click(); }
  function scheduleRender(delay=60){ clearTimeout(renderTimer);renderTimer=setTimeout(()=>render(true),delay); }
  function safeFont(value){ const v=String(value||'Arial').replace(/[^A-Za-z0-9 _-]/g,'').slice(0,48);return subtitleFonts.includes(v)?v:'Arial'; }
  function subtitlePoint(sub={}){
    if(sub.customPosition)return {x:clamp(sub.x,.05,.95,.5),y:clamp(sub.y,.05,.95,.88)};
    const pos=String(sub.position||'auto');const resolved=pos==='auto'?(Number(selectedScene()?.anchorY)>=.62?'top':'bottom'):pos;return {x:.5,y:resolved==='top'?.14:resolved==='center'?.5:.86};
  }
  function commitSubtitlePatch(patch,reason='v1000-subtitle-style'){
    const st=clone(suiteState());st.subtitles=st.subtitles||{};Object.assign(st.subtitles,patch||{});suite()?.importState?.(st);unified()?.commit?.(reason);lastFp='';scheduleRender(15);
  }
  function ensureAssetTransform(scene){ if(!scene)return null;scene.assetTransform={fit:'fill',zoom:1,anchorX:.5,anchorY:.5,...(scene.assetTransform||{})};return scene.assetTransform; }
  function ensureSourceTransform(scene){ if(!scene)return null;scene.sourceTransform={fit:'fill',zoom:1,anchorX:.5,anchorY:.5,...(scene.sourceTransform||{})};return scene.sourceTransform; }
  function mediaTransform(scene,media=currentMedia(scene)){return media?.source==='source'?ensureSourceTransform(scene):ensureAssetTransform(scene);}
  function sceneDuration(scene){ return Math.max(.1,Number(scene?.end||0)-Number(scene?.start||0)); }
  function outputDuration(){ return scenes().reduce((sum,s)=>sum+sceneDuration(s),0); }
  function snapTime(value){ const n=Math.max(0,Number(value)||0);return timelineSnap?Math.round(n*20)/20:n; }
  function ensureSceneAdvanced(scene){
    if(!scene)return null;
    const d=sceneDuration(scene);
    const br=scene.brollTiming&&typeof scene.brollTiming==='object'?scene.brollTiming:{};
    scene.brollTiming={start:clamp(br.start,0,Math.max(0,d-.1),0),end:clamp(br.end,.1,d,d),sourceOffset:clamp(br.sourceOffset,0,3600,0)};
    if(scene.brollTiming.end<=scene.brollTiming.start+.1)scene.brollTiming.end=Math.min(d,scene.brollTiming.start+.1);
    const tt=scene.textTiming&&typeof scene.textTiming==='object'?scene.textTiming:{};
    scene.textTiming={start:clamp(tt.start,0,Math.max(0,d-.05),0),end:clamp(tt.end,.05,d,d),animation:['none','fade','pop','slide_up'].includes(tt.animation)?tt.animation:'fade'};
    if(scene.textTiming.end<=scene.textTiming.start+.05)scene.textTiming.end=Math.min(d,scene.textTiming.start+.05);
    const am=scene.audioMix&&typeof scene.audioMix==='object'?scene.audioMix:{};
    scene.audioMix={volume:clamp(am.volume,0,2,1),fadeIn:clamp(am.fadeIn,0,Math.max(0,d/2),0),fadeOut:clamp(am.fadeOut,0,Math.max(0,d/2),0),muted:am.muted===true};
    const at=ensureAssetTransform(scene);if(at&&!['static','zoom_in','zoom_out','pan_left','pan_right'].includes(at.motion))at.motion='static';
    return scene;
  }
  function brollWindow(scene){ensureSceneAdvanced(scene);const d=sceneDuration(scene),x=scene?.brollTiming||{};return {start:clamp(x.start,0,d,0),end:clamp(x.end,0,d,d),sourceOffset:clamp(x.sourceOffset,0,3600,0)};}
  function textWindow(scene){ensureSceneAdvanced(scene);const d=sceneDuration(scene),x=scene?.textTiming||{};return {start:clamp(x.start,0,d,0),end:clamp(x.end,0,d,d),animation:x.animation||'fade'};}
  function audioMix(scene){ensureSceneAdvanced(scene);return scene?.audioMix||{volume:1,fadeIn:0,fadeOut:0,muted:false};}
  function markerList(){const p=core()?.state?.plan;if(!p)return [];if(!Array.isArray(p.timelineMarkers))p.timelineMarkers=[];return p.timelineMarkers;}
  function addTimelineMarker(time=timelineTime,label=''){const total=outputDuration(),t=Math.max(0,Math.min(total,snapTime(time)));markerList().push({id:`m-${Date.now()}-${++markerSeq}`,time:Number(t.toFixed(3)),label:String(label||`Mốc ${markerList().length+1}`).slice(0,60)});unified()?.commit?.('v1000-marker-add');lastFp='';scheduleRender(0);return t;}
  function deleteTimelineMarker(id){const list=markerList(),i=list.findIndex(x=>String(x.id)===String(id));if(i<0)return;list.splice(i,1);unified()?.commit?.('v1000-marker-delete');lastFp='';scheduleRender(0);}
  function markerMarkup(total){return markerList().map(m=>{const t=clamp(m.time,0,total,0);return `<button type="button" class="v1000-marker" data-v1000-marker="${esc(m.id)}" style="left:${(84+t*timelineScale).toFixed(2)}px" title="${esc(m.label||'Marker')} · ${t.toFixed(2)}s"><i></i><span>${esc(m.label||'M')}</span></button>`}).join('');}
  function preflightIssues(){
    const list=scenes(),issues=[];if(!list.length)return ['Storyboard đang trống.'];
    list.forEach((scene,i)=>{ensureSceneAdvanced(scene);const d=sceneDuration(scene),tw=textWindow(scene),bw=brollWindow(scene),am=audioMix(scene);if(d<.8)issues.push(`Cảnh ${i+1}: ngắn hơn 0.8s.`);if(!String(scene.caption||'').trim())issues.push(`Cảnh ${i+1}: chưa có caption.`);if(currentMedia(scene).source!=='source'&&bw.end-bw.start<.3)issues.push(`Cảnh ${i+1}: B-roll ngắn hơn 0.3s.`);if(tw.end-tw.start<.2)issues.push(`Cảnh ${i+1}: text hiển thị quá ngắn.`);if(am.fadeIn+am.fadeOut>d+.01)issues.push(`Cảnh ${i+1}: tổng fade audio dài hơn scene.`)});
    const total=outputDuration();markerList().forEach((m,i)=>{if(Number(m.time)>total+.01)issues.push(`Marker ${i+1}: nằm ngoài timeline.`)});return issues;
  }
  function showPreflight(){const issues=preflightIssues();setMessage(issues.length?`Preflight: ${issues.slice(0,3).join(' · ')}${issues.length>3?` · +${issues.length-3} lỗi nữa`:''}`:'Preflight PASS: timeline, B-roll, text và audio hợp lệ. ',issues.length?'bad':'good');}
  function setQuickRatio(r){const el=$('ratio');if(!el||!['9:16','16:9','1:1','4:5'].includes(r))return;el.value=r;el.dispatchEvent(new Event('change',{bubbles:true}));lastFp='';scheduleRender(0);}
  function sceneAtTimelineTime(time){
    const list=scenes();let cursor=0;
    for(let i=0;i<list.length;i++){const d=sceneDuration(list[i]);if(time<cursor+d||i===list.length-1)return {index:i,local:Math.max(0,Math.min(d,time-cursor)),offset:cursor,duration:d};cursor+=d}
    return {index:Math.max(0,list.length-1),local:0,offset:0,duration:0};
  }
  function timelineRuler(total){
    const major=total>180?10:total>90?5:1,minor=major===1?.5:major/5,items=[];
    for(let t=0;t<=total+.001;t+=minor){const isMajor=Math.abs((t/major)-Math.round(t/major))<.001;items.push(`<i class="${isMajor?'major':'minor'}" style="left:${(t*timelineScale).toFixed(2)}px"><span>${isMajor?`${Math.round(t)}s`:''}</span></i>`)}
    return items.join('');
  }
  function timelineSegments(list){let cursor=0;return list.map((scene,index)=>{const duration=sceneDuration(scene),offset=cursor;cursor+=duration;return {scene,index,duration,offset,left:offset*timelineScale,width:Math.max(34,duration*timelineScale)}});}
  function timelineTrackClip(seg,type,selected,voice,sub){
    const s=seg.scene;ensureSceneAdvanced(s);const active=seg.index===selected?' active':'';
    if(type==='video')return `<div class="v1000-tl-clip video${active}" draggable="true" data-v1000-tl-scene="${seg.index}" data-v1000-track="video" style="left:${seg.left.toFixed(2)}px;width:${seg.width.toFixed(2)}px"><i class="v1000-trim-handle left" data-v1000-trim="left" title="Trim source in"></i><b>C${seg.index+1}</b><span>${esc(s.caption||s.reason||'Scene')}</span><em>${seg.duration.toFixed(1)}s</em><i class="v1000-trim-handle right" data-v1000-trim="right" title="Trim source out"></i></div>`;
    if(type==='broll'){
      const media=currentMedia(s),has=media.source!=='source';if(!has)return '';
      const bw=brollWindow(s),left=(seg.offset+bw.start)*timelineScale,width=Math.max(24,(bw.end-bw.start)*timelineScale);
      return `<div class="v1000-tl-clip broll${active}" data-v1000-tl-scene="${seg.index}" data-v1000-track="broll" style="left:${left.toFixed(2)}px;width:${width.toFixed(2)}px"><i class="v1000-trim-handle left cyan" data-v1000-broll-trim="left"></i><b>◫</b><span>${esc(media.name)}</span><em>${(bw.end-bw.start).toFixed(1)}s</em><i class="v1000-trim-handle right cyan" data-v1000-broll-trim="right"></i></div>`;
    }
    if(type==='text'){
      if(sub.enabled===false||!String(s.caption||'').trim())return '';
      const tw=textWindow(s),left=(seg.offset+tw.start)*timelineScale,width=Math.max(24,(tw.end-tw.start)*timelineScale);
      return `<div class="v1000-tl-clip text${active}" data-v1000-tl-scene="${seg.index}" data-v1000-track="text" style="left:${left.toFixed(2)}px;width:${width.toFixed(2)}px"><i class="v1000-trim-handle left text" data-v1000-text-trim="left"></i><b>T</b><span>${esc(s.caption)}</span><em>${esc(tw.animation)}</em><i class="v1000-trim-handle right text" data-v1000-text-trim="right"></i></div>`;
    }
    const audioMode=String(voice.mode||'source'),label=audioMode==='tts'?'TTS':audioMode==='mix'?'Mix source + TTS':'Audio nguồn',hasAudio=audioMode!=='tts'||String(s.narration||s.voiceText||s.caption||'').trim(),am=audioMix(s);
    return hasAudio?`<div class="v1000-tl-clip audio${active}${am.muted?' muted':''}" data-v1000-tl-scene="${seg.index}" data-v1000-track="audio" style="left:${seg.left.toFixed(2)}px;width:${seg.width.toFixed(2)}px"><b>♪</b><span>${esc(label)} · ${am.muted?'MUTE':Math.round(am.volume*100)+'%'}</span><canvas class="v1000-wave-canvas" data-v1000-wave="${seg.index}" width="300" height="26"></canvas></div>`:'';
  }
  function timelineMarkup(list,selected,ss){
    const total=outputDuration(),width=Math.max(760,total*timelineScale+40),segments=timelineSegments(list),voice=ss.voice||{},sub=ss.subtitles||{},play=Math.max(0,Math.min(total,timelineTime));
    const track=(type,label,desc)=>`<div class="v1000-track"><div class="v1000-track-label"><b>${label}</b><span>${desc}</span></div><div class="v1000-track-lane" data-v1000-lane="${type}" style="width:${width}px">${segments.map(seg=>timelineTrackClip(seg,type,selected,voice,sub)).join('')}</div></div>`;
    return `<section class="v1000-timeline-pro"><div class="v1000-tl-head"><div><b>Timeline Studio Pro</b><span>B-roll/Text độc lập · waveform thật · marker · audio fade/volume · keyboard edit · final renderer đọc cùng state.</span></div><span class="v1000-tl-version">v10.00</span></div><div class="v1000-tl-toolbar"><button class="v60-btn primary" id="v1000TimelinePlay">${timelinePlaying?'❚❚ Tạm dừng':'▶ Phát timeline'}</button><button class="v60-btn" id="v1000TimelineStop">■ Dừng</button><code id="v1000TimelineTime">${play.toFixed(2)} / ${total.toFixed(2)}s</code><button class="v60-btn" id="v1000TimelineMarker">＋ Marker</button><button class="v60-btn" id="v1000Preflight">✓ Preflight</button><span class="v1000-tl-spacer"></span><label>Zoom <input id="v1000TimelineZoom" type="range" min="36" max="140" step="4" value="${timelineScale}"></label><label><input id="v1000TimelineSnap" type="checkbox" ${timelineSnap?'checked':''}> Snap 0.05s</label><button class="v60-btn" id="v1000TimelineSplit">Split</button><button class="v60-btn" id="v1000TimelineDuplicate">Duplicate</button><button class="v60-btn danger" id="v1000TimelineDelete" ${list.length<=1?'disabled':''}>Xóa scene</button></div><div class="v1000-ratio-quick"><b>Canvas nhanh</b>${['9:16','16:9','1:1','4:5'].map(r=>`<button type="button" data-v1000-ratio="${r}" class="${$('ratio')?.value===r?'active':''}">${r}</button>`).join('')}<span>M: marker · S: split · Space: play/pause · J/K/L: lùi/dừng/phát</span></div><div class="v1000-tl-scroll" id="v1000TimelineScroll"><div class="v1000-ruler-row"><div class="v1000-track-label ruler"><b>TIME</b></div><div class="v1000-ruler" style="width:${width}px">${timelineRuler(total)}</div></div>${track('video','VIDEO','Scene chính / ripple output')}${track('broll','B-ROLL','Kéo/trim vùng B-roll')}${track('text','TEXT','Timing + animation')}${track('audio','AUDIO','Waveform + gain/fade')}${markerMarkup(total)}<i class="v1000-playhead" id="v1000Playhead" style="left:${(84+play*timelineScale).toFixed(2)}px"><span></span></i></div><div class="v1000-tl-note">Preview nhanh dùng video gốc và chuyển động gần đúng; dùng Test để xem chuyển cảnh, chữ và âm thanh đã dựng. Mọi thao tác ghi trực tiếp vào storyboard. B-roll/text timing và audio mix được final renderer v10 sử dụng; không có timeline giả song song.</div></section>`;
  }
  function updatePlayheadDom(){
    const total=outputDuration();timelineTime=Math.max(0,Math.min(total,timelineTime));const head=$('v1000Playhead'),label=$('v1000TimelineTime');if(head)head.style.left=`${84+timelineTime*timelineScale}px`;if(label)label.textContent=`${timelineTime.toFixed(2)} / ${total.toFixed(2)}s`;
  }
  function seekPreviewForTimeline(time,{select=false,playing=false}={}){
    const hit=sceneAtTimelineTime(time),scene=scenes()[hit.index];if(!scene)return;
    if(select&&hit.index!==selectedIndex())selectScene(hit.index);
    const source=$('sourcePreview'),live=$('v1000LiveVideo'),media=currentMedia(scene),bw=brollWindow(scene);
    for(const [video,target] of [[source,Math.max(0,Number(scene.start||0)+hit.local)],[live,media.source==='source'?Math.max(0,Number(scene.start||0)+hit.local):Math.max(0,bw.sourceOffset+hit.local-bw.start)]]){
      if(!video||video===live&&hit.index!==selectedIndex())continue;
      // currentTime assignment performs a seek. During playback the decoder runs
      // normally; correct only a real drift or an explicit scrub.
      const sync=()=>{try{if(!video.seeking&&(!playing||Math.abs(video.currentTime-target)>.22))video.currentTime=target;if(playing&&video.paused)video.play().catch(()=>{})}catch(_){}};
      if(video.readyState>=1)sync();
    }
    paintTimelineMotion(scene,hit.local,media);
  }
  function paintTimelineMotion(scene,local,media){
    const e=$('v1000LiveVideo')||$('v1000LiveImage'),camera=window.QTBCameraMotion;if(!e||!camera)return;
    const t=mediaTransform(scene,media)||{},m=camera.forScene(scene,media.source!=='source'),v=m?camera.sample(m,local/sceneDuration(scene)):{zoom:1,x:t.anchorX??.5,y:t.anchorY??.5};
    e.style.transform=`scale(${clamp(t.zoom,.8,1.6,1)*v.zoom})`;e.style.transformOrigin=`${v.x*100}% ${v.y*100}%`;
    const caption=$('v1000LiveCaption')?.parentElement;if(caption){const tw=textWindow(scene);caption.hidden=local<tw.start||local>=tw.end}
  }
  function setTimelineTime(value,{select=false}={}){timelineTime=snapTime(value);updatePlayheadDom();seekPreviewForTimeline(timelineTime,{select,playing:timelinePlaying});}
  function pauseTimeline(){timelinePlaying=false;timelinePreviewEnd=null;cancelAnimationFrame(timelineRaf);timelineRaf=0;timelineClock=0;for(const v of [$('sourcePreview'),$('v1000LiveVideo')])v?.pause();const btn=$('v1000TimelinePlay');if(btn)btn.textContent='▶ Phát timeline';}
  function playTimeline(){
    if(timelinePlaying){pauseTimeline();return}const total=outputDuration();if(timelineTime>=total-.02)timelineTime=0;timelinePlaying=true;timelineClock=performance.now()-timelineTime*1000;seekPreviewForTimeline(timelineTime,{select:true,playing:true});
    const tick=now=>{if(!timelinePlaying)return;const v=$('v1000LiveVideo');if(v&&v.readyState<3&&!v.ended){timelineClock=now-timelineTime*1000;timelineRaf=requestAnimationFrame(tick);return}const next=(now-timelineClock)/1000;if(timelinePreviewEnd!==null&&next>=timelinePreviewEnd){timelineTime=timelinePreviewEnd;updatePlayheadDom();pauseTimeline();return}if(next>=total){timelineTime=total;updatePlayheadDom();pauseTimeline();return}const before=sceneAtTimelineTime(timelineTime).index;timelineTime=next;const hit=sceneAtTimelineTime(timelineTime);updatePlayheadDom();if(hit.index!==before&&hit.index!==selectedIndex())selectScene(hit.index);seekPreviewForTimeline(timelineTime,{playing:true});timelineRaf=requestAnimationFrame(tick)};
    const btn=$('v1000TimelinePlay');if(btn)btn.textContent='❚❚ Tạm dừng';timelineRaf=requestAnimationFrame(tick);
  }
  function moveTimelineScene(from,to){const list=scenes();if(from===to||from<0||to<0||from>=list.length||to>=list.length)return;const [item]=list.splice(from,1);list.splice(to,0,item);selectScene(to);commitScene('v1000-timeline-reorder');}
  function splitTimelineAtPlayhead(){
    const list=scenes(),hit=sceneAtTimelineTime(timelineTime),s=list[hit.index];if(!s||hit.local<.8||hit.duration-hit.local<.8)return setMessage('Đưa playhead cách hai mép scene ít nhất 0.8 giây rồi Split.','bad');
    const cut=Number(s.start||0)+hit.local,a=clone(s),b=clone(s);a.end=cut;b.start=cut;b.id=`${s.id||'scene'}-split-${Date.now()}`;list.splice(hit.index,1,a,b);selectScene(hit.index+1);commitScene('v1000-timeline-split');setMessage(`Đã split cảnh ${hit.index+1} tại ${timelineTime.toFixed(2)}s.`,'good');
  }
  function duplicateTimelineScene(){const list=scenes(),i=selectedIndex(),s=list[i];if(!s)return;const copy=clone(s);copy.id=`${s.id||'scene'}-copy-${Date.now()}`;list.splice(i+1,0,copy);selectScene(i+1);commitScene('v1000-timeline-duplicate');}
  function deleteTimelineScene(){const list=scenes(),i=selectedIndex();if(list.length<=1)return;if(!confirm(`Xóa cảnh ${i+1}?`))return;list.splice(i,1);selectScene(Math.min(i,list.length-1));timelineTime=Math.min(timelineTime,outputDuration());commitScene('v1000-timeline-delete');}
  function bindTimeline(){
    $('v1000TimelinePlay')?.addEventListener('click',playTimeline);$('v1000TimelineStop')?.addEventListener('click',()=>{pauseTimeline();timelineTime=0;updatePlayheadDom();seekPreviewForTimeline(0,{select:true})});
    $('v1000TimelineZoom')?.addEventListener('input',e=>{timelineScale=Math.round(clamp(e.target.value,36,140,64));const host=$('v1000TimelinePro');if(host){host.outerHTML=`<div id="v1000TimelinePro">${timelineMarkup(scenes(),selectedIndex(),suiteState())}</div>`;bindTimeline();updatePlayheadDom();drawWaveforms()}});
    $('v1000TimelineSnap')?.addEventListener('change',e=>{timelineSnap=!!e.target.checked});$('v1000TimelineSplit')?.addEventListener('click',splitTimelineAtPlayhead);$('v1000TimelineDuplicate')?.addEventListener('click',duplicateTimelineScene);$('v1000TimelineDelete')?.addEventListener('click',deleteTimelineScene);$('v1000TimelineMarker')?.addEventListener('click',()=>addTimelineMarker());$('v1000Preflight')?.addEventListener('click',showPreflight);
    document.querySelectorAll('[data-v1000-ratio]').forEach(b=>b.addEventListener('click',()=>setQuickRatio(b.dataset.v1000Ratio)));
    document.querySelectorAll('[data-v1000-marker]').forEach(b=>b.addEventListener('dblclick',e=>{e.stopPropagation();deleteTimelineMarker(b.dataset.v1000Marker)}));
    const scroll=$('v1000TimelineScroll');if(scroll){scroll.addEventListener('pointerdown',e=>{if(e.target.closest?.('.v1000-tl-clip,.v1000-tl-toolbar,.v1000-track-label,.v1000-marker'))return;const rect=scroll.getBoundingClientRect(),x=e.clientX-rect.left+scroll.scrollLeft-84;setTimelineTime(x/timelineScale);scroll.setPointerCapture?.(e.pointerId);const move=ev=>{const r=scroll.getBoundingClientRect(),px=ev.clientX-r.left+scroll.scrollLeft-84;setTimelineTime(px/timelineScale)};const up=()=>{scroll.removeEventListener('pointermove',move);scroll.removeEventListener('pointerup',up);scroll.removeEventListener('pointercancel',up);seekPreviewForTimeline(timelineTime,{select:true})};scroll.addEventListener('pointermove',move);scroll.addEventListener('pointerup',up);scroll.addEventListener('pointercancel',up)})}
    document.querySelectorAll('[data-v1000-tl-scene]').forEach(clip=>{const i=Number(clip.dataset.v1000TlScene);clip.addEventListener('click',e=>{if(e.target.closest?.('[data-v1000-trim],[data-v1000-broll-trim],[data-v1000-text-trim]'))return;selectScene(i)});if(clip.dataset.v1000Track==='video'){clip.addEventListener('dragstart',e=>{if(e.target.closest?.('[data-v1000-trim]')){e.preventDefault();return}timelineDragIndex=i;clip.classList.add('dragging')});clip.addEventListener('dragend',()=>{timelineDragIndex=-1;clip.classList.remove('dragging')});clip.addEventListener('dragover',e=>e.preventDefault());clip.addEventListener('drop',e=>{e.preventDefault();if(timelineDragIndex>=0)moveTimelineScene(timelineDragIndex,i)})}});
    document.querySelectorAll('[data-v1000-trim]').forEach(handle=>handle.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();const clip=handle.closest('[data-v1000-tl-scene]'),i=Number(clip?.dataset.v1000TlScene),s=scenes()[i];if(!s)return;const side=handle.dataset.v1000Trim,startX=e.clientX,origStart=Number(s.start||0),origEnd=Number(s.end||origStart+1),sourceMax=Number(core()?.state?.sourceDuration||Infinity);handle.setPointerCapture?.(e.pointerId);const move=ev=>{const delta=(ev.clientX-startX)/timelineScale;if(side==='left')s.start=Math.max(0,Math.min(origEnd-.8,origStart+delta));else s.end=Math.min(sourceMax,Math.max(origStart+.8,origEnd+delta));ensureSceneAdvanced(s);clip.style.width=`${Math.max(34,sceneDuration(s)*timelineScale)}px`;clip.querySelector('em')&&(clip.querySelector('em').textContent=`${sceneDuration(s).toFixed(1)}s`)};const up=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',up);timelineTime=Math.min(timelineTime,outputDuration());commitScene(side==='left'?'v1000-timeline-trim-in':'v1000-timeline-trim-out')};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up)}));
    bindSubclipDrag('broll');bindSubclipDrag('text');drawWaveforms();
  }
  function bindSubclipDrag(type){
    const dataAttr=type==='broll'?'v1000BrollTrim':'v1000TextTrim',sel=type==='broll'?'[data-v1000-track="broll"]':'[data-v1000-track="text"]';
    document.querySelectorAll(sel).forEach(clip=>{const i=Number(clip.dataset.v1000TlScene),scene=scenes()[i];if(!scene)return;const seg=timelineSegments(scenes())[i],win=type==='broll'?brollWindow(scene):textWindow(scene);clip.addEventListener('pointerdown',e=>{if(e.target.closest?.(type==='broll'?'[data-v1000-broll-trim]':'[data-v1000-text-trim]'))return;e.preventDefault();const sx=e.clientX,origStart=win.start,len=win.end-win.start,d=sceneDuration(scene);clip.setPointerCapture?.(e.pointerId);const move=ev=>{const start=Math.max(0,Math.min(d-len,origStart+(ev.clientX-sx)/timelineScale)),w=type==='broll'?scene.brollTiming:scene.textTiming;w.start=snapTime(start);w.end=Math.min(d,w.start+len);clip.style.left=`${(seg.offset+w.start)*timelineScale}px`};const up=()=>{clip.removeEventListener('pointermove',move);clip.removeEventListener('pointerup',up);clip.removeEventListener('pointercancel',up);commitScene(`v1000-${type}-move`)};clip.addEventListener('pointermove',move);clip.addEventListener('pointerup',up);clip.addEventListener('pointercancel',up)});});
    document.querySelectorAll(type==='broll'?'[data-v1000-broll-trim]':'[data-v1000-text-trim]').forEach(handle=>handle.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();const clip=handle.closest('[data-v1000-tl-scene]'),i=Number(clip?.dataset.v1000TlScene),scene=scenes()[i];if(!scene)return;ensureSceneAdvanced(scene);const side=type==='broll'?handle.dataset.v1000BrollTrim:handle.dataset.v1000TextTrim,w=type==='broll'?scene.brollTiming:scene.textTiming,d=sceneDuration(scene),sx=e.clientX,os=w.start,oe=w.end;handle.setPointerCapture?.(e.pointerId);const move=ev=>{const delta=(ev.clientX-sx)/timelineScale;if(side==='left')w.start=Math.max(0,Math.min(oe-.1,snapTime(os+delta)));else w.end=Math.min(d,Math.max(os+.1,snapTime(oe+delta)));clip.style.width=`${Math.max(24,(w.end-w.start)*timelineScale)}px`;const seg=timelineSegments(scenes())[i];clip.style.left=`${(seg.offset+w.start)*timelineScale}px`};const up=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',up);commitScene(`v1000-${type}-trim-${side}`)};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up)}));
  }
  async function loadWaveformBuffer(){
    if(waveformBuffer)return waveformBuffer;if(waveformPromise)return waveformPromise;const url=core()?.state?.sourceUrl;if(!url||!window.AudioContext&&!window.webkitAudioContext)return null;
    waveformPromise=(async()=>{try{const Ctx=window.AudioContext||window.webkitAudioContext,ctx=new Ctx(),r=await fetch(url),ab=await r.arrayBuffer(),buf=await ctx.decodeAudioData(ab.slice(0));waveformBuffer=buf;try{await ctx.close()}catch(_){}return buf}catch(_){return null}finally{waveformPromise=null}})();return waveformPromise;
  }
  async function drawWaveforms(){
    const canvases=[...document.querySelectorAll('[data-v1000-wave]')];if(!canvases.length)return;const buf=await loadWaveformBuffer();canvases.forEach(canvas=>{const ctx=canvas.getContext?.('2d');if(!ctx)return;const w=canvas.width||300,h=canvas.height||26;ctx.clearRect(0,0,w,h);ctx.globalAlpha=.72;ctx.strokeStyle='#86efac';ctx.lineWidth=1;ctx.beginPath();if(buf){const i=Number(canvas.dataset.v1000Wave)||0,scene=scenes()[i],ch=buf.getChannelData(0),sr=buf.sampleRate,start=Math.max(0,Math.floor(Number(scene?.start||0)*sr)),end=Math.min(ch.length,Math.floor(Number(scene?.end||0)*sr)),span=Math.max(1,end-start),step=Math.max(1,Math.floor(span/w));for(let x=0;x<w;x++){let peak=0;const a=start+x*step,b=Math.min(end,a+step);for(let n=a;n<b;n++)peak=Math.max(peak,Math.abs(ch[n]||0));const y=peak*(h*.45);ctx.moveTo(x,h/2-y);ctx.lineTo(x,h/2+y)}}else{for(let x=0;x<w;x+=4){const y=(Math.sin(x*.37)+1)*.22*h+.08*h;ctx.moveTo(x,h/2-y/2);ctx.lineTo(x,h/2+y/2)}}ctx.stroke()})
  }

  function currentMedia(scene){
    const c=core();
    if(!scene||!c)return {kind:'empty',url:'',name:'Chưa có media'};
    if(scene.assetId){
      const a=suite()?.assetById?.(scene.assetId);
      if(a?.fileUrl)return {kind:String(a.mime||'').startsWith('video/')?'video':'image',url:a.fileUrl,name:a.name||'Project asset',source:'library',transform:scene.assetTransform||{}};
    }
    if(scene.useMedia && Number.isInteger(Number(scene.assetIndex)) && Number(scene.assetIndex)>=0){
      const m=c.state?.media?.[Number(scene.assetIndex)];
      if(m?.url)return {kind:String(m.file?.type||'').startsWith('video/')?'video':'image',url:m.url,name:m.file?.name||'Media cục bộ',source:'local'};
    }
    if(c.state?.sourceUrl)return {kind:'video',url:c.state.sourceUrl,name:'Video nguồn',source:'source'};
    return {kind:'empty',url:'',name:'Chưa có media'};
  }

  function brollOptions(scene){
    const local=Array.isArray(core()?.state?.media)?core().state.media:[];
    const library=Array.isArray(suite()?.getAssets?.())?suite().getAssets():[];
    const current=scene?.assetId?`library:${scene.assetId}`:scene?.useMedia&&Number(scene.assetIndex)>=0?`local:${Number(scene.assetIndex)}`:'source';
    const opts=[`<option value="source" ${current==='source'?'selected':''}>Video nguồn</option>`];
    local.forEach((m,i)=>opts.push(`<option value="local:${i}" ${current===`local:${i}`?'selected':''}>Local · ${esc(m.file?.name||`Media ${i+1}`)}</option>`));
    library.forEach(a=>opts.push(`<option value="library:${esc(a.id)}" ${current===`library:${a.id}`?'selected':''}>Library · ${esc(a.name||a.id)}</option>`));
    return opts.join('');
  }

  function previewMarkup(scene){
    const media=currentMedia(scene),ss=suiteState(),sub=ss.subtitles||{};
    let body='<div class="v1000-live-empty">Chọn video nguồn hoặc B-roll cho cảnh này để xem nhanh.</div>';
    const transform=mediaTransform(scene,media)||{};
    const fit=transform.fit==='fit'?'contain':'cover';
    const zoom=clamp(transform.zoom,.8,1.6,1);
    const originX=clamp(transform.anchorX,0,1,.5)*100;
    const originY=clamp(transform.anchorY,0,1,.5)*100;
    const mediaStyle=`object-fit:${fit};object-position:${originX}% ${originY}%;transform:scale(${zoom});transform-origin:${originX}% ${originY}%`;
    if(media.kind==='video')body=`<video id="v1000LiveVideo" src="${esc(media.url)}" muted playsinline loop style="${mediaStyle}"></video>`;
    if(media.kind==='image')body=`<img id="v1000LiveImage" src="${esc(media.url)}" alt="${esc(media.name)}" style="${mediaStyle}">`;
    const caption=String(scene?.caption||'').trim();
    const preset=['clean','headline','viral','karaoke'].includes(sub.preset)?sub.preset:'clean';
    const pt=subtitlePoint(sub),fontSize=clamp(sub.fontSize,12,72,20),font=safeFont(sub.fontFamily),previewSize=clamp(fontSize*.5,7,34,10);
    const layerMedia=activeLayer==='media'?' selected':'',layerSubtitle=activeLayer==='subtitle'?' selected':'';
    const safe=showSafeZone?'<div class="v1000-safe-zone"><span>SAFE ZONE</span></div>':'';
    const captionLayer=sub.enabled!==false&&caption?`<div class="v1000-live-caption ${preset}${layerSubtitle}" data-v1000-layer="subtitle" style="left:${(pt.x*100).toFixed(2)}%;top:${(pt.y*100).toFixed(2)}%"><span id="v1000LiveCaption" style="font-family:${esc(font)};font-size:${previewSize.toFixed(1)}px">${esc(caption)}</span><i class="v1000-resize-handle" data-v1000-resize="subtitle" title="Kéo để đổi cỡ chữ"></i></div>`:'';
    const anchor=media.kind!=='empty'?`<i class="v1000-media-anchor" style="left:${originX.toFixed(2)}%;top:${originY.toFixed(2)}%"></i>`:'';
    return `<div class="v1000-live-stage ${ratioClass()}" data-v1000-stage>${safe}<div class="v1000-media-layer${layerMedia}" data-v1000-layer="media">${body}${anchor}</div><div class="v1000-live-meta">CẢNH ${selectedIndex()+1} · ${esc(media.name)}</div>${captionLayer}</div>`;
  }

  function layerInspector(scene,sub,media){
    const t={fit:'fill',zoom:1,anchorX:.5,anchorY:.5,...(mediaTransform(scene,media)||{})};
    const font=safeFont(sub.fontFamily),fontSize=Math.round(clamp(sub.fontSize,12,72,20));
    if(activeLayer==='media')return `<div class="v1000-canvas-inspector"><div class="v1000-inspector-head"><b>Layer Media</b><span>${media.source==='source'?'Video nguồn: kéo để đặt khung riêng cho cảnh này · zoom/fit được giữ khi render final.':'Kéo trực tiếp trên preview để đổi điểm crop.'}</span></div><div class="v1000-inspector-grid"><label><span>Fit</span><select id="v1000MediaFit"><option value="fill" ${t.fit!=='fit'?'selected':''}>Fill</option><option value="fit" ${t.fit==='fit'?'selected':''}>Fit</option></select></label><label><span>Zoom ${Number(t.zoom).toFixed(2)}×</span><input id="v1000MediaZoom" type="range" min="0.8" max="1.6" step="0.02" value="${clamp(t.zoom,.8,1.6,1)}"></label><button class="v60-btn" id="v1000ResetMedia">Reset khung</button></div></div>`;
    return `<div class="v1000-canvas-inspector"><div class="v1000-inspector-head"><b>Layer Text / Subtitle</b><span>Kéo chữ để đặt vị trí · kéo chấm góc để resize.</span></div><div class="v1000-inspector-grid"><label><span>Font</span><select id="v1000CanvasFont">${subtitleFonts.map(x=>`<option value="${x}" ${font===x?'selected':''}>${x}</option>`).join('')}</select></label><label><span>Cỡ chữ</span><input id="v1000CanvasFontSize" type="number" min="12" max="72" step="1" value="${fontSize}"></label><button class="v60-btn" id="v1000ResetSubtitle">Reset vị trí</button></div></div>`;
  }

  function advancedSceneMarkup(scene){
    ensureSceneAdvanced(scene);const d=sceneDuration(scene),bw=brollWindow(scene),tw=textWindow(scene),am=audioMix(scene),at=ensureAssetTransform(scene)||{};
    return `<div class="v1000-divider"></div><div class="v1000-panel-title"><b>Timeline nâng cao</b><span>Scene ${selectedIndex()+1}</span></div><div class="v1000-advanced-grid"><label><span>B-roll vào</span><input id="v1000BrollIn" type="number" min="0" max="${d.toFixed(2)}" step="0.05" value="${bw.start.toFixed(2)}"></label><label><span>B-roll ra</span><input id="v1000BrollOut" type="number" min="0.1" max="${d.toFixed(2)}" step="0.05" value="${bw.end.toFixed(2)}"></label><label><span>Asset offset</span><input id="v1000BrollOffset" type="number" min="0" max="3600" step="0.05" value="${bw.sourceOffset.toFixed(2)}"></label><label><span>B-roll motion</span><select id="v1000BrollMotion">${[['static','Static'],['zoom_in','Zoom in'],['zoom_out','Zoom out'],['pan_left','Pan left'],['pan_right','Pan right']].map(([v,n])=>`<option value="${v}" ${at.motion===v?'selected':''}>${n}</option>`).join('')}</select></label><label><span>Text vào</span><input id="v1000TextIn" type="number" min="0" max="${d.toFixed(2)}" step="0.05" value="${tw.start.toFixed(2)}"></label><label><span>Text ra</span><input id="v1000TextOut" type="number" min="0.05" max="${d.toFixed(2)}" step="0.05" value="${tw.end.toFixed(2)}"></label><label><span>Text animation</span><select id="v1000TextAnimation">${[['none','None'],['fade','Fade'],['pop','Pop'],['slide_up','Slide up']].map(([v,n])=>`<option value="${v}" ${tw.animation===v?'selected':''}>${n}</option>`).join('')}</select></label><label><span>Audio source</span><input id="v1000AudioVolume" type="range" min="0" max="2" step="0.05" value="${am.volume}"><em>${Math.round(am.volume*100)}%</em></label><label><span>Fade in</span><input id="v1000AudioFadeIn" type="number" min="0" max="${(d/2).toFixed(2)}" step="0.05" value="${am.fadeIn.toFixed(2)}"></label><label><span>Fade out</span><input id="v1000AudioFadeOut" type="number" min="0" max="${(d/2).toFixed(2)}" step="0.05" value="${am.fadeOut.toFixed(2)}"></label><label class="check"><span><input id="v1000AudioMute" type="checkbox" ${am.muted?'checked':''}> Mute scene</span></label></div>`;
  }

  function fingerprint(){
    const list=scenes(),idx=selectedIndex(),s=list[idx]||{};const ss=suiteState();const assets=suite()?.getAssets?.()||[];
    try{return JSON.stringify({idx,count:list.length,scene:{start:s.start,end:s.end,caption:s.caption,reason:s.reason,narration:s.narration,voiceText:s.voiceText,assetId:s.assetId,assetIndex:s.assetIndex,useMedia:s.useMedia,assetQuery:s.assetQuery,cameraMove:s.cameraMove,motionMode:s.motionMode,transition:s.transition,assetTransform:s.assetTransform,sourceTransform:s.sourceTransform,brollTiming:s.brollTiming,textTiming:s.textTiming,audioMix:s.audioMix},markers:core()?.state?.plan?.timelineMarkers,ratio:$('ratio')?.value,voice:ss.voice,sub:ss.subtitles,assets:assets.map(a=>[a.id,a.name,a.updatedAt]),local:(core()?.state?.media||[]).map(x=>[x.file?.name,x.file?.size])});}catch(_){return String(Date.now())}
  }

  function render(force=false){
    const host=$('qtbEditorPro'); if(!host)return;
    const fp=fingerprint(); if(!force&&fp===lastFp)return; lastFp=fp;
    const list=scenes();
    if(!list.length){host.innerHTML='<div class="v1000-editor-empty"><b>Editor Pro v10.00 đang chờ storyboard.</b><br>Tạo Storyboard AI ở bước 5. Sau đó bạn có thể kéo thả timeline, sửa từng scene, đổi B-roll, subtitle, voice và preview ngay mà chưa cần render full.</div>';return;}
    const i=selectedIndex(),scene=list[i],dur=Math.max(.1,Number(scene.end||0)-Number(scene.start||0)),ss=suiteState(),voice=ss.voice||{},sub=ss.subtitles||{},media=currentMedia(scene);
    host.innerHTML=`<div class="v1000-editor">
      <div class="v1000-editor-head"><div><b>Creator Editor Pro</b><span>Canvas trực quan: chọn layer · kéo subtitle/B-roll · resize chữ · đổi font · safe zone · AI scene tools. Timeline kéo thả vẫn nằm ngay phía dưới.</span></div><span class="v1000-version">v10.00</span></div>
      <div class="v1000-editor-toolbar"><button class="v60-btn" id="v1000Undo">↶ Undo</button><button class="v60-btn" id="v1000Redo">↷ Redo</button><button class="v60-btn" id="v1000Save">Lưu ngay</button><span class="v1000-spacer"></span><button class="v60-btn" id="v1000OpenAssets">B-roll Library</button><button class="v60-btn" id="v1000OpenVoice">Voice & Subtitle</button><button class="v60-btn primary" id="v1000Preview">▶ Preview cảnh</button></div>
      <div class="v1000-scene-nav">${list.map((s,n)=>`<button type="button" class="${n===i?'active':''}" data-v1000-scene="${n}"><b>Cảnh ${n+1} · ${Math.max(.1,Number(s.end||0)-Number(s.start||0)).toFixed(1)}s</b><span>${esc(s.caption||s.reason||'Chưa có caption')}</span></button>`).join('')}</div>
      <div class="v1000-editor-grid">
        <section class="v1000-panel"><div class="v1000-panel-title"><b>Canvas Preview</b><span>Kéo · resize · safe zone</span></div><div class="v1000-layerbar"><button type="button" class="${activeLayer==='media'?'active':''}" data-v1000-layer-select="media">▧ Media</button><button type="button" class="${activeLayer==='subtitle'?'active':''}" data-v1000-layer-select="subtitle">T Text / Subtitle</button><label><input id="v1000SafeZone" type="checkbox" ${showSafeZone?'checked':''}> Safe zone</label></div><div class="v1000-live-frame">${previewMarkup(scene)}</div>${layerInspector(scene,sub,media)}<div class="v1000-preview-actions"><button class="v60-btn" id="v1000Play">▶ Phát</button><button class="v60-btn" id="v1000Restart">↺ Từ đầu cảnh</button><button class="v60-btn" id="v1000Test10">Render test 10s</button></div><div class="v1000-helper">Canvas Preview không phải final render. Vị trí/font subtitle và crop B-roll được lưu vào cùng state mà renderer thật đọc.</div></section>
        <section class="v1000-panel"><div class="v1000-panel-title"><b>Scene ${i+1}</b><span>${dur.toFixed(1)} giây</span></div><div class="v1000-form-grid">
          <label class="v1000-field wide"><span>Caption / headline</span><input id="v1000Caption" maxlength="220" value="${esc(scene.caption||'')}"></label>
          <label class="v1000-field wide"><span>Lời đọc / nội dung phụ</span><textarea id="v1000Narration" maxlength="1200">${esc(scene.narration||scene.voiceText||scene.reason||'')}</textarea></label>
          <label class="v1000-field"><span>Source start</span><input id="v1000Start" type="number" min="0" step="0.05" value="${Number(scene.start||0).toFixed(2)}"></label>
          <label class="v1000-field"><span>Source end</span><input id="v1000End" type="number" min="0.1" step="0.05" value="${Number(scene.end||0).toFixed(2)}"></label>
          <label class="v1000-field"><span>Camera</span><select id="v1000Camera">${cameras.map(x=>`<option value="${x}" ${scene.cameraMove===x?'selected':''}>${esc(cameraNames[x]||x)}</option>`).join('')}</select></label>
          <label class="v1000-field"><span>Transition</span><select id="v1000Transition">${transitions.map(x=>`<option value="${x}" ${scene.transition===x?'selected':''}>${esc(({cut:'Cắt thẳng',fade:'Hòa cảnh',slide_left:'Trượt vào từ phải',slide_right:'Trượt vào từ trái',zoom:'Hòa cảnh · zoom theo camera',whip:'Trượt nhanh'}[x])||x)}</option>`).join('')}</select></label>
          <label class="v1000-field wide"><span>B-roll cảnh này</span><select id="v1000Broll">${brollOptions(scene)}</select></label>
          <label class="v1000-field wide"><span>Từ khóa tìm B-roll</span><input id="v1000AssetQuery" maxlength="180" value="${esc(scene.assetQuery||'')}"></label>
        </div><div class="v1000-current-broll"><i>◫</i><div><b>${esc(media.name)}</b><span>${media.source==='library'?'Asset Library':media.source==='local'?'Media đã upload':'Nguồn chính'}</span></div></div><div class="v1000-helper">Đổi B-roll chỉ tác động scene đang chọn. Trim source giữ nguyên khi AI viết lại nội dung.</div></section>
        <section class="v1000-panel"><div class="v1000-panel-title"><b>AI Scene Tools</b><span>Giữ trim + B-roll</span></div><div class="v1000-ai-box"><textarea id="v1000Instruction" placeholder="Ví dụ: hook mạnh hơn, ít chữ, giữ đúng dữ kiện, visual dễ tìm B-roll…"></textarea><div class="v1000-ai-actions"><button class="v60-btn primary" id="v1000Regenerate" ${regenerating?'disabled':''}>${regenerating?'Đang viết lại…':'✦ Regenerate scene'}</button><button class="v60-btn" id="v1000OpenDirector">Mở AI Director</button></div><div class="v1000-ai-msg ${messageType}" id="v1000AiMsg">${esc(messageText)}</div></div><div class="v1000-divider"></div><div class="v1000-panel-title"><b>Voice & Subtitle nhanh</b><span>Áp dụng toàn project</span></div><div class="v1000-quick-settings">
          <label class="v1000-setting"><span>Voice mode</span><select id="v1000VoiceMode"><option value="source" ${voice.mode==='source'?'selected':''}>Audio nguồn</option><option value="tts" ${voice.mode==='tts'?'selected':''}>TTS</option><option value="mix" ${voice.mode==='mix'?'selected':''}>Mix</option></select></label>
          <label class="v1000-setting"><span>Voice</span><select id="v1000VoiceId">${[['vi','Tiếng Việt'],['en','English'],['zh','Chinese'],['common','Chung · chưa phân loại']].map(([lang,label])=>{const opts=Object.entries(voiceNames).filter(([id])=>{if(!id.startsWith('eleven:'))return lang==='vi';const item=(window.QTBElevenVoices||[]).find(v=>'eleven:'+v.voice_id===id);return (item?.language||'common')===lang}).map(([id,name])=>`<option value="${esc(id)}" ${voice.voiceId===id?'selected':''}>${esc(name)}</option>`).join('');return opts?`<optgroup label="${label}">${opts}</optgroup>`:''}).join('')}</select></label>
          <label class="v1000-setting"><span>Subtitle preset</span><select id="v1000SubtitlePreset">${['clean','headline','viral','karaoke'].map(x=>`<option value="${x}" ${sub.preset===x?'selected':''}>${x}</option>`).join('')}</select></label>
          <label class="v1000-setting"><span>Vị trí subtitle</span><select id="v1000SubtitlePosition">${['auto','bottom','center','top','custom'].map(x=>`<option value="${x}" ${(x==='custom'?sub.customPosition:!sub.customPosition&&sub.position===x)?'selected':''}>${x}</option>`).join('')}</select></label>
          <label class="v1000-setting"><span>Font subtitle</span><select id="v1000SubtitleFont">${subtitleFonts.map(x=>`<option value="${x}" ${safeFont(sub.fontFamily)===x?'selected':''}>${x}</option>`).join('')}</select></label>
          <label class="v1000-setting"><span>Cỡ chữ</span><input id="v1000SubtitleFontSize" type="number" min="12" max="72" step="1" value="${Math.round(clamp(sub.fontSize,12,72,20))}"></label>
          <label class="v1000-setting wide"><span><input id="v1000SubtitleEnabled" type="checkbox" ${sub.enabled!==false?'checked':''} style="width:auto;min-height:0;margin-right:5px">Burn subtitle vào final</span></label>
        </div>${advancedSceneMarkup(scene)}<div class="v1000-shortcuts"><span>Ctrl/Cmd + S · Save</span><span>Ctrl/Cmd + Z · Undo ngoài ô nhập</span><span>Shift + Ctrl/Cmd + Z · Redo</span><span>Arrow · nudge layer</span></div></section>
      </div>
      <div id="v1000TimelinePro">${timelineMarkup(list,i,ss)}</div>
    </div>`;
    bind();
    bindTimeline();
    setupLiveVideo(scene,media);
    updatePlayheadDom();
    if(timelinePlaying)setTimeout(()=>seekPreviewForTimeline(timelineTime,{playing:true}),0);
  }

  function setupLiveVideo(scene,media){
    const video=$('v1000LiveVideo');if(!video)return;
    const start=media.source==='source'?Math.max(0,Number(scene.start)||0):brollWindow(scene).sourceOffset;
    const end=media.source==='source'?Math.max(start+.1,Number(scene.end)||start+3):Infinity;
    const seek=()=>{if(timelinePlaying){seekPreviewForTimeline(timelineTime,{playing:true});return}try{video.currentTime=start}catch(_){}};
    if(video.readyState>=1)seek();else video.addEventListener('loadedmetadata',seek,{once:true});
    video.addEventListener('timeupdate',()=>{if(!timelinePlaying&&Number.isFinite(end)&&video.currentTime>=end-.03){video.currentTime=start;if(!video.paused)video.play().catch(()=>{})}});
  }

  function selectScene(index){ unified()?.setSelectedScene?.(index); lastFp='';scheduleRender(0); }
  function commitScene(reason){ scenes().forEach(ensureSceneAdvanced);core()?.renderPlan?.();unified()?.commit?.(reason);timelineTime=Math.min(timelineTime,outputDuration());lastFp='';scheduleRender(10); }

  function applyBroll(value){
    const scene=selectedScene();if(!scene)return;
    delete scene.assetId;delete scene.assetTransform;scene.useMedia=false;scene.assetIndex=-1;
    if(String(value).startsWith('local:')){scene.useMedia=true;scene.assetIndex=Math.max(0,Number(String(value).split(':')[1])||0);scene.assetTransform={fit:'fill',zoom:1,anchorX:.5,anchorY:.5};}
    else if(String(value).startsWith('library:')){scene.assetId=String(value).slice(8);scene.assetIndex=-1;scene.useMedia=false;scene.assetTransform={fit:'fill',zoom:1,anchorX:.5,anchorY:.5};}
    if(currentMedia(scene).source!=='source'){const d=sceneDuration(scene);scene.brollTiming={start:0,end:d,sourceOffset:0};ensureAssetTransform(scene).motion='static';}commitScene('v1000-broll');suite()?.renderAssets?.(true);
  }

  function applySuiteSetting(){
    const st=clone(suiteState());st.voice=st.voice||{};st.subtitles=st.subtitles||{};
    st.voice.mode=$('v1000VoiceMode')?.value||st.voice.mode||'source';st.voice.voiceId=$('v1000VoiceId')?.value||st.voice.voiceId||'vi-narrator';
    st.subtitles.preset=$('v1000SubtitlePreset')?.value||st.subtitles.preset||'clean';
    const pos=$('v1000SubtitlePosition')?.value||st.subtitles.position||'auto';
    if(pos==='custom'){st.subtitles.customPosition=true;st.subtitles.smartPosition=false;const pt=subtitlePoint(st.subtitles);st.subtitles.x=pt.x;st.subtitles.y=pt.y;}else{st.subtitles.customPosition=false;st.subtitles.position=pos;st.subtitles.smartPosition=pos==='auto';}
    st.subtitles.fontFamily=safeFont($('v1000SubtitleFont')?.value||st.subtitles.fontFamily);st.subtitles.fontSize=Math.round(clamp($('v1000SubtitleFontSize')?.value,12,72,st.subtitles.fontSize||20));st.subtitles.enabled=$('v1000SubtitleEnabled')?.checked!==false;
    suite()?.importState?.(st);unified()?.commit?.('v1000-voice-subtitle');lastFp='';scheduleRender(20);
  }

  function updateMediaPreview(t){
    const mediaEl=$('v1000LiveVideo')||$('v1000LiveImage');if(mediaEl){const x=clamp(t.anchorX,0,1,.5)*100,y=clamp(t.anchorY,0,1,.5)*100,z=clamp(t.zoom,.8,1.6,1);mediaEl.style.objectPosition=`${x}% ${y}%`;mediaEl.style.transform=`scale(${z})`;mediaEl.style.transformOrigin=`${x}% ${y}%`;}
    const anchor=document.querySelector('.v1000-media-anchor');if(anchor){anchor.style.left=`${clamp(t.anchorX,0,1,.5)*100}%`;anchor.style.top=`${clamp(t.anchorY,0,1,.5)*100}%`;}
  }

  function bindCanvas(){
    document.querySelectorAll('[data-v1000-layer-select]').forEach(btn=>btn.onclick=()=>{activeLayer=btn.dataset.v1000LayerSelect==='media'?'media':'subtitle';lastFp='';render(true)});
    $('v1000SafeZone')?.addEventListener('change',e=>{showSafeZone=!!e.target.checked;lastFp='';render(true)});
    $('v1000CanvasFont')?.addEventListener('change',e=>commitSubtitlePatch({fontFamily:safeFont(e.target.value)},'v1000-subtitle-font'));
    $('v1000CanvasFontSize')?.addEventListener('change',e=>commitSubtitlePatch({fontSize:Math.round(clamp(e.target.value,12,72,20))},'v1000-subtitle-size'));
    $('v1000ResetSubtitle')?.addEventListener('click',()=>commitSubtitlePatch({customPosition:false,position:'auto',smartPosition:true,x:.5,y:.86},'v1000-subtitle-reset'));
    $('v1000ResetMedia')?.addEventListener('click',()=>{const s=selectedScene(),m=currentMedia(s);if(!s)return;if(m.source==='source')s.sourceTransform={fit:'fill',zoom:1,anchorX:.5,anchorY:.5};else s.assetTransform={fit:'fill',zoom:1,anchorX:.5,anchorY:.5};commitScene('v1000-media-reset')});
    $('v1000MediaFit')?.addEventListener('change',e=>{const s=selectedScene(),t=mediaTransform(s);if(!t)return;t.fit=e.target.value==='fit'?'fit':'fill';commitScene('v1000-media-fit')});
    $('v1000MediaZoom')?.addEventListener('input',e=>{const s=selectedScene(),t=mediaTransform(s);if(!t)return;t.zoom=clamp(e.target.value,.8,1.6,1);updateMediaPreview(t)});
    $('v1000MediaZoom')?.addEventListener('change',e=>{const s=selectedScene(),t=mediaTransform(s);if(!t)return;t.zoom=clamp(e.target.value,.8,1.6,1);commitScene('v1000-media-zoom')});
    const stage=document.querySelector('[data-v1000-stage]'),caption=document.querySelector('[data-v1000-layer="subtitle"]'),handle=document.querySelector('[data-v1000-resize="subtitle"]'),mediaLayer=document.querySelector('[data-v1000-layer="media"]');
    if(caption){caption.addEventListener('pointerdown',e=>{
      if(e.target===handle)return;e.preventDefault();activeLayer='subtitle';const rect=stage.getBoundingClientRect(),st=suiteState().subtitles||{},pt=subtitlePoint(st),sx=e.clientX,sy=e.clientY;caption.setPointerCapture?.(e.pointerId);
      const move=ev=>{const x=clamp(pt.x+(ev.clientX-sx)/Math.max(1,rect.width),.05,.95,.5),y=clamp(pt.y+(ev.clientY-sy)/Math.max(1,rect.height),.05,.95,.88);caption.style.left=`${x*100}%`;caption.style.top=`${y*100}%`;caption.dataset.draftX=String(x);caption.dataset.draftY=String(y)};
      const up=ev=>{caption.removeEventListener('pointermove',move);caption.removeEventListener('pointerup',up);caption.removeEventListener('pointercancel',up);const x=clamp(caption.dataset.draftX,.05,.95,pt.x),y=clamp(caption.dataset.draftY,.05,.95,pt.y);commitSubtitlePatch({customPosition:true,x,y},'v1000-subtitle-drag')};caption.addEventListener('pointermove',move);caption.addEventListener('pointerup',up);caption.addEventListener('pointercancel',up);
    })}
    if(handle){handle.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();activeLayer='subtitle';const span=$('v1000LiveCaption'),start=Math.round(clamp(suiteState().subtitles?.fontSize,12,72,20)),sx=e.clientX,sy=e.clientY;handle.setPointerCapture?.(e.pointerId);
      const move=ev=>{const size=Math.round(clamp(start+((ev.clientX-sx)-(ev.clientY-sy))*.22,12,72,start));handle.dataset.draftSize=String(size);if(span)span.style.fontSize=`${clamp(size*.5,7,34,10)}px`;};
      const up=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',up);commitSubtitlePatch({fontSize:Math.round(clamp(handle.dataset.draftSize,12,72,start))},'v1000-subtitle-resize')};handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up);
    })}
    if(mediaLayer){mediaLayer.addEventListener('pointerdown',e=>{if(activeLayer!=='media'||e.target.closest?.('.v1000-live-caption'))return;const s=selectedScene(),media=currentMedia(s),t=mediaTransform(s,media);if(!t)return;e.preventDefault();const rect=stage.getBoundingClientRect(),sx=e.clientX,sy=e.clientY,ax=t.anchorX,ay=t.anchorY;mediaLayer.setPointerCapture?.(e.pointerId);
      const move=ev=>{t.anchorX=clamp(ax-(ev.clientX-sx)/Math.max(1,rect.width),0,1,.5);t.anchorY=clamp(ay-(ev.clientY-sy)/Math.max(1,rect.height),0,1,.5);updateMediaPreview(t)};
      const up=()=>{mediaLayer.removeEventListener('pointermove',move);mediaLayer.removeEventListener('pointerup',up);mediaLayer.removeEventListener('pointercancel',up);commitScene('v1000-media-drag')};mediaLayer.addEventListener('pointermove',move);mediaLayer.addEventListener('pointerup',up);mediaLayer.addEventListener('pointercancel',up);
    })}
  }

  async function regenerateSelected(){
    if(regenerating)return;const list=scenes(),i=selectedIndex(),scene=list[i];if(!scene)return;
    const instruction=String($('v1000Instruction')?.value||'').trim()||'Làm scene rõ hơn, cuốn hút hơn, ít lặp ý và tạo assetQuery dễ tìm B-roll.';
    regenerating=true;setMessage(`Đang viết lại cảnh ${i+1}…`);render(true);
    try{
      const payload={article:String($('article')?.value||'').trim(),instruction,scene:{...clone(scene),headline:scene.headline||scene.caption||'',narration:scene.narration||scene.voiceText||scene.reason||'',visualBrief:scene.visualBrief||scene.reason||'',assetQuery:scene.assetQuery||scene.caption||'',seconds:Math.max(1.2,Number(scene.end||0)-Number(scene.start||0))},previous:list[i-1]||null,next:list[i+1]||null,index:i,count:list.length,duration:Number($('duration')?.value||core()?.state?.plan?.totalSeconds||60)};
      const quoteResponse=await fetch('/api/video60/scene-director/regenerate/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const quote=await quoteResponse.json().catch(()=>({}));if(!quoteResponse.ok||quote.success===false)throw new Error(quote.error||'Không lấy được báo giá AI.');if(quote.maxCoins&&!window.confirm(`Viết lại cảnh bằng ${quote.provider}? Tối đa ${quote.maxCoins} Coin; trừ theo mức gọi API thực tế.`))return;const r=await fetch('/api/video60/scene-director/regenerate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,acceptedCoins:quote.maxCoins||0})});const d=await r.json().catch(()=>({}));if(!r.ok||d.success===false)throw new Error(d.error||'Không regenerate được scene.');
      const next=d.scene||{};const keep={start:scene.start,end:scene.end,assetId:scene.assetId,assetIndex:scene.assetIndex,useMedia:scene.useMedia,assetTransform:scene.assetTransform};
      scene.headline=next.headline||scene.headline||scene.caption||'';scene.caption=next.headline||scene.caption||'';scene.narration=next.narration||scene.narration||scene.voiceText||'';scene.voiceText=next.narration||scene.voiceText||scene.narration||'';scene.reason=next.visualBrief||next.narration||scene.reason||'';scene.visualBrief=next.visualBrief||scene.visualBrief||'';scene.assetQuery=next.assetQuery||scene.assetQuery||'';scene.cameraMove=next.cameraMove||scene.cameraMove||'static';scene.cameraIntensity=clamp(next.cameraIntensity,.2,1,scene.cameraIntensity||.6);scene.motionMode=next.motionMode||scene.motionMode||'clean';scene.transition=next.transition||scene.transition||'cut';scene.effect=effectFromCamera(scene.cameraMove);Object.assign(scene,keep);
      commitScene('v1000-scene-regenerate');setMessage(`Cảnh ${i+1} đã được viết lại · ${d.coinCost||0} Coin${next.changeNote?`: ${next.changeNote}`:''}. Trim và B-roll được giữ nguyên.`,'good');
    }catch(e){setMessage(e.message||'Không regenerate được scene.','bad');}
    finally{regenerating=false;lastFp='';render(true);}
  }

  function bind(){
    document.querySelectorAll('[data-v1000-scene]').forEach(btn=>btn.onclick=()=>selectScene(Number(btn.dataset.v1000Scene)));
    $('v1000Undo').onclick=()=>{$('qtbUndo')?.click();setTimeout(()=>{lastFp='';render(true)},25)};
    $('v1000Redo').onclick=()=>{$('qtbRedo')?.click();setTimeout(()=>{lastFp='';render(true)},25)};
    $('v1000Save').onclick=()=>{$('qtbSaveNow')?.click();setMessage('Đã gửi snapshot hiện tại vào autosave/Workspace.','good')};
    $('v1000OpenAssets').onclick=()=>switchTab('qtbAssetsPanel');$('v1000OpenVoice').onclick=()=>switchTab('qtbVoicePanel');$('v1000OpenDirector').onclick=()=>switchTab('qtbDirectorPanel');
    $('v1000Preview').onclick=()=>{pauseTimeline();const i=selectedIndex(),list=scenes();timelineTime=list.slice(0,i).reduce((n,s)=>n+sceneDuration(s),0);timelinePreviewEnd=timelineTime+sceneDuration(list[i]);playTimeline();};
    $('v1000Play').onclick=()=>{const v=$('v1000LiveVideo');if(v){if(v.paused)v.play().catch(()=>{});else v.pause();}};
    $('v1000Restart').onclick=()=>{const scene=selectedScene(),media=currentMedia(scene),v=$('v1000LiveVideo');if(v){v.currentTime=media.source==='source'?Math.max(0,Number(scene?.start)||0):0;v.play().catch(()=>{})}};
    $('v1000Test10').onclick=()=>core()?.renderVideo?.(10);
    $('v1000Regenerate').onclick=regenerateSelected;
    $('v1000Caption').oninput=e=>{const cap=$('v1000LiveCaption');if(cap)cap.textContent=e.target.value};
    $('v1000Caption').onchange=e=>{const s=selectedScene();if(!s)return;s.caption=e.target.value;s.headline=s.headline||e.target.value;commitScene('v1000-caption')};
    $('v1000Narration').onchange=e=>{const s=selectedScene();if(!s)return;s.narration=e.target.value;s.voiceText=e.target.value;s.reason=s.reason||e.target.value;commitScene('v1000-narration')};
    $('v1000Start').onchange=e=>{const s=selectedScene();if(!s)return;const max=Number(core()?.state?.sourceDuration||Infinity);s.start=Math.min(max,Math.max(0,Number(e.target.value)||0));if(Number(s.end)<=s.start)s.end=Math.min(max,s.start+1);commitScene('v1000-trim')};
    $('v1000End').onchange=e=>{const s=selectedScene();if(!s)return;const max=Number(core()?.state?.sourceDuration||Infinity);s.end=Math.min(max,Math.max(Number(s.start||0)+.1,Number(e.target.value)||Number(s.start||0)+1));commitScene('v1000-trim')};
    $('v1000Camera').onchange=e=>{const s=selectedScene();if(!s)return;delete s.cameraPath;delete s.customMotion;if(s.assetTransform)s.assetTransform.motion='static';s.cameraExplicit=true;s.cameraMove=e.target.value;s.effect=effectFromCamera(s.cameraMove);commitScene('v1000-camera')};
    $('v1000Transition').onchange=e=>{const s=selectedScene();if(!s)return;s.transition=e.target.value;commitScene('v1000-transition')};
    $('v1000Broll').onchange=e=>applyBroll(e.target.value);
    $('v1000AssetQuery').onchange=e=>{const s=selectedScene();if(!s)return;s.assetQuery=e.target.value;commitScene('v1000-asset-query')};
    ['v1000VoiceMode','v1000VoiceId','v1000SubtitlePreset','v1000SubtitlePosition','v1000SubtitleFont','v1000SubtitleFontSize','v1000SubtitleEnabled'].forEach(id=>$(id)?.addEventListener('change',applySuiteSetting));
    const bindNum=(id,fn)=>$(id)?.addEventListener('change',e=>{const s=selectedScene();if(!s)return;ensureSceneAdvanced(s);fn(s,Number(e.target.value));commitScene(`v1000-${id}`)});
    bindNum('v1000BrollIn',(s,v)=>{const d=sceneDuration(s);s.brollTiming.start=clamp(v,0,Math.max(0,s.brollTiming.end-.1),0);s.brollTiming.end=Math.min(d,s.brollTiming.end)});
    bindNum('v1000BrollOut',(s,v)=>{const d=sceneDuration(s);s.brollTiming.end=clamp(v,s.brollTiming.start+.1,d,d)});
    bindNum('v1000BrollOffset',(s,v)=>s.brollTiming.sourceOffset=clamp(v,0,3600,0));
    $('v1000BrollMotion')?.addEventListener('change',e=>{const s=selectedScene(),t=ensureAssetTransform(s);if(!t)return;t.motion=['zoom_in','zoom_out','pan_left','pan_right'].includes(e.target.value)?e.target.value:'static';commitScene('v1000-broll-motion')});
    bindNum('v1000TextIn',(s,v)=>s.textTiming.start=clamp(v,0,Math.max(0,s.textTiming.end-.05),0));bindNum('v1000TextOut',(s,v)=>s.textTiming.end=clamp(v,s.textTiming.start+.05,sceneDuration(s),sceneDuration(s)));
    $('v1000TextAnimation')?.addEventListener('change',e=>{const s=selectedScene();if(!s)return;ensureSceneAdvanced(s);s.textTiming.animation=['none','fade','pop','slide_up'].includes(e.target.value)?e.target.value:'fade';commitScene('v1000-text-animation')});
    $('v1000AudioVolume')?.addEventListener('input',e=>{const em=e.target.parentElement?.querySelector('em');if(em)em.textContent=`${Math.round(Number(e.target.value||0)*100)}%`});bindNum('v1000AudioVolume',(s,v)=>s.audioMix.volume=clamp(v,0,2,1));bindNum('v1000AudioFadeIn',(s,v)=>s.audioMix.fadeIn=clamp(v,0,sceneDuration(s)/2,0));bindNum('v1000AudioFadeOut',(s,v)=>s.audioMix.fadeOut=clamp(v,0,sceneDuration(s)/2,0));$('v1000AudioMute')?.addEventListener('change',e=>{const s=selectedScene();if(!s)return;ensureSceneAdvanced(s);s.audioMix.muted=!!e.target.checked;commitScene('v1000-audio-mute')});
    bindCanvas();
  }

  function installKeyboard(){
    document.addEventListener('keydown',e=>{
      const tag=String(e.target?.tagName||'').toLowerCase(),editing=['input','textarea','select'].includes(tag)||e.target?.isContentEditable;
      if(!editing&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&document.querySelector('#qtbTimelinePanel.active')){e.preventDefault();const step=e.shiftKey?.02:.008;if(activeLayer==='subtitle'){const sub=suiteState().subtitles||{},pt=subtitlePoint(sub);const x=clamp(pt.x+(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0),.05,.95,.5),y=clamp(pt.y+(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0),.05,.95,.88);commitSubtitlePatch({customPosition:true,x,y},'v1000-subtitle-nudge')}else{const s=selectedScene(),media=currentMedia(s);if(media.source!=='source'){const t=ensureAssetTransform(s);t.anchorX=clamp(t.anchorX+(e.key==='ArrowLeft'?step:e.key==='ArrowRight'?-step:0),0,1,.5);t.anchorY=clamp(t.anchorY+(e.key==='ArrowUp'?step:e.key==='ArrowDown'?-step:0),0,1,.5);commitScene('v1000-media-nudge')}}return;}
      if(!editing&&e.code==='Space'&&document.querySelector('#qtbTimelinePanel.active')){e.preventDefault();playTimeline();return;}
      if(!editing&&document.querySelector('#qtbTimelinePanel.active')){const k=String(e.key||'').toLowerCase();if(k==='m'){e.preventDefault();addTimelineMarker();return}if(k==='s'){e.preventDefault();splitTimelineAtPlayhead();return}if(k==='k'){e.preventDefault();pauseTimeline();return}if(k==='l'){e.preventDefault();if(!timelinePlaying)playTimeline();return}if(k==='j'){e.preventDefault();pauseTimeline();setTimelineTime(Math.max(0,timelineTime-1),{select:true});return}if((e.key==='Delete'||e.key==='Backspace')&&!editing){e.preventDefault();deleteTimelineScene();return}}
      if(!(e.ctrlKey||e.metaKey))return;
      if(String(e.key).toLowerCase()==='s'){e.preventDefault();$('qtbSaveNow')?.click();setMessage('Đã lưu snapshot.','good');return;}
      if(String(e.key).toLowerCase()==='z'&&!editing){e.preventDefault();if(e.shiftKey)$('qtbRedo')?.click();else $('qtbUndo')?.click();setTimeout(()=>{lastFp='';render(true)},25);}
    });
  }

  function install(){
    if(installed)return;if(!core()||!unified()||!suite())return setTimeout(install,90);installed=true;installKeyboard();
    const firstTab=document.querySelector('.qtb-creator-tab[data-target="qtbTimelinePanel"]');if(firstTab)firstTab.textContent='Editor Pro';
    render(true);
    window.addEventListener('qtb:creator-core-ready',()=>{lastFp='';render(true)});
    document.querySelectorAll('.qtb-creator-tab').forEach(btn=>btn.addEventListener('click',()=>{if(btn.dataset.target==='qtbTimelinePanel'){lastFp='';setTimeout(()=>render(true),0)}}));
    setInterval(()=>{const host=$('qtbEditorPro');if(!host)return;const active=document.activeElement;if(active&&active.closest?.('#qtbEditorPro'))return;const fp=fingerprint();if(fp!==lastFp)render(true);},500);
    window.QTBCreatorEditorV1000={render,regenerateSelected,previewSelected:()=>core()?.previewScene?.(selectedIndex()),selectedIndex,playTimeline,pauseTimeline,setTimelineTime,sceneAtTimelineTime,splitTimelineAtPlayhead,addTimelineMarker,deleteTimelineMarker,preflightIssues,brollWindow,textWindow,audioMix,ensureSceneAdvanced};
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install);else install();
})();
