(() => {
 'use strict';
 const $=id=>document.getElementById(id),core=()=>window.QTBThreadsCore;
 const fresh=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join('');
 const valid=id=>/^[a-f0-9]{24}$/.test(String(id));
 let tabId;try{tabId=sessionStorage.getItem('qtbThreadsTab');if(!valid(tabId)){tabId=fresh();sessionStorage.setItem('qtbThreadsTab',tabId)}}catch(_){tabId=fresh()}
 let ownerKey='',current=null,dirty=false,conflict=false,saving=null,saveTimer=0,localTimer=0,pollTimer=0,generation=0,loading=false,starting=false,job=null,epoch=0;
 const defaultTitle='Dự án Threads mới';
 const active=j=>['queued','running','cancelling'].includes(j?.status);
 function label(text){$('tcSaveState').textContent=text}
 function problem(e){core().status(e.message||'Không hoàn tất thao tác.',true)}
 async function api(url,init){const r=await fetch(url,{cache:'no-store',...init});const d=await r.json().catch(()=>({}));if(!r.ok||!d.success){const e=Error(d.error||'Không kết nối được máy chủ.');e.status=r.status;throw e}return d}
 let dbPromise;
 function database(){if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open('qtb-threads-projects-v121',1);req.onupgradeneeded=()=>req.result.createObjectStore('drafts',{keyPath:'key'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('Trình duyệt không lưu được bản nháp.'))});return dbPromise}
 async function records(){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('drafts'),req=tx.objectStore('drafts').getAll();req.onsuccess=()=>resolve(req.result.filter(x=>x.ownerKey===ownerKey));req.onerror=()=>reject(req.error)})}
 async function store(record){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('drafts','readwrite');tx.objectStore('drafts').put(record);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)})}
 function localRecord(){return {key:`${ownerKey}:${current.id}:${tabId}`,ownerKey,id:current.id,tabId,title:current.title,revision:current.revision,updatedAt:Date.now(),dirty,data:core().snapshot()}}
 async function saveLocal(){if(!current||!ownerKey||loading)return;await store(localRecord())}
 function controls(){core().setBusy(loading||starting||active(job));for(const id of ['tcSaveProject','tcSaveCopy','tcLoadServer'])$(id).disabled=loading||starting||active(job);$('tcCancelJob').hidden=!active(job);$('tcRetryJob').hidden=!job||!['failed','cancelled'].includes(job.status);$('tcLoadServer').hidden=!conflict;$('tcSaveCopy').hidden=!conflict;}

 function changed(){if(loading||!current)return;dirty=true;generation++;label('Đang lưu thay đổi…');clearTimeout(localTimer);localTimer=setTimeout(()=>saveLocal().then(()=>label(conflict?'Bản nháp đã lưu trên máy · cần xử lý xung đột':'Đã lưu trên máy · đang đồng bộ…')).catch(()=>label('Chưa lưu trên máy; cần kết nối để lưu máy chủ.')),200);clearTimeout(saveTimer);if(!conflict)saveTimer=setTimeout(()=>flush().catch(problem),1000)}
 async function flush(){
  clearTimeout(saveTimer);clearTimeout(localTimer);
  if(saving){await saving;if(dirty&&!conflict)return flush();return}
  if(!current||!dirty)return;$('tcSaveProject').hidden=true;if(conflict)throw Error('Có thay đổi ở tab/thiết bị khác. Lưu thành bản sao hoặc tải bản máy chủ.');
  const id=current.id,version=generation,captured=core().snapshot();
  saving=(async()=>{
   let localSaved=false;try{await saveLocal();localSaved=true}catch(_){label('Đang lưu lên máy chủ…')}
   const form=new FormData(),data={id,revision:current.revision,title:current.title,voice:captured.voice,width:captured.width,top:captured.top,scenes:[],background:captured.background?.assetId||null,uploadBackground:false};
   let index=0;for(const s of captured.scenes){const scene={id:String(s.id),assetId:s.assetId||null,text:s.text,voice:s.voice||''};if(s.file&&!s.assetId){scene.uploadIndex=index++;form.append('screenshots',s.file,s.file.name)}data.scenes.push(scene)}
   if(captured.background?.file&&!captured.background.assetId){data.uploadBackground=true;form.append('background',captured.background.file,captured.background.file.name)}
   form.append('project',JSON.stringify(data));
   try{
    const result=await api('/api/motion/threads-projects',{method:'POST',body:form});if(current?.id!==id)return;
    current.revision=result.project.revision;core().setAssetIds(result.project,captured);dirty=generation!==version;
    $('tcVoiceState').textContent=`${result.project.scenes.filter(s=>s.voiceUrl).length}/${result.project.scenes.length} giọng đã có trong dự án. Thử lại sẽ dùng các giọng còn khớp lời đọc.`;
    try{await saveLocal()}catch(_){}
    label(dirty?'Đang lưu thay đổi tiếp…':'Đã lưu lên máy chủ');
   }catch(e){if(e.status===409){conflict=true;controls();label('Bản nháp ở máy này khác bản máy chủ. Chọn lưu bản sao hoặc tải bản máy chủ.')}else {$('tcSaveProject').hidden=false;label(localSaved?'Đã lưu bản nháp trên máy. Thử đồng bộ lại khi có mạng.':'Chưa lưu được bản nháp. Giữ trang mở và thử đồng bộ lại.')}throw e}
  })();
  try{await saving}finally{saving=null}
  if(dirty&&!conflict)return flush();
 }
 async function projectsForOwner(){const data=await api('/api/motion/threads-projects');ownerKey=data.ownerKey;return data.projects}
 async function hydrate(p,local){
  async function file(id){if(!id)return null;const matching=local?.data.scenes.find(s=>s.assetId===id)?.file||(local?.data.background?.assetId===id?local.data.background.file:null);if(matching)return matching;const response=await fetch(`/api/motion/threads-projects/${p.id}/asset/${id}`,{cache:'no-store'});if(!response.ok)throw Error('Không tải được media dự án. Kiểm tra mạng rồi mở lại.');const blob=await response.blob();return new File([blob],p.assets[id].name,{type:p.assets[id].mime})}
  const scenes=[];for(const s of p.scenes)scenes.push({...s,file:await file(s.assetId),expanded:false});
  return {scenes,background:p.background?{assetId:p.background,file:await file(p.background)}:null,voice:p.voice,width:p.width,top:p.top,output:p.output};
 }
 function remember(id){try{localStorage.setItem('qtbThreadsCurrent:'+ownerKey,id)}catch(_){}const url=new URL(location.href);url.searchParams.set('project',id);history.replaceState(null,'',url)}
 function showJob(j){job=j;$('tcResumeJob').hidden=true;controls();if(!j)return;if(j.status==='done'&&j.kind!=='render'){core().nextStep();return}$('tcRetryJob').textContent=j.kind==='render'?'Xuất lại, dùng giọng đã có':'Thử lại phần chưa xong';
  const title=j.status==='queued'?'Đang chờ xử lý':j.status==='failed'||j.status==='cancelled'?(j.error||'Tác vụ đã dừng'):j.status==='done'?(j.kind==='voice'?'Giọng đọc đã sẵn sàng':j.kind==='read'?'Đã nhận chữ cho các cảnh':'Video đã sẵn sàng'):j.kind==='voice'?`Đã tạo ${j.current}/${j.total} giọng`:j.kind==='read'?`Đã nhận chữ ${j.current}/${j.total} cảnh`:j.stage==='render'?`Đang ghép ${Number(j.current||0).toFixed(1)}/${Number(j.total||0).toFixed(1)} giây`:'Đang chuẩn bị âm thanh';
  core().report(j.status==='done'?'done':j.status==='failed'||j.status==='cancelled'?'error':j.kind==='voice'?'voicing':j.kind==='read'?'reading':'rendering',title,{current:j.current,total:j.total,target:j.kind==='read'?'#tcImageSection':j.kind==='voice'?'#tcVoiceSection':j.status==='done'?'#tcResult':'#tcExportSection',detail:active(j)?'Bạn có thể chuyển trang; máy chủ tiếp tục xử lý.':`${j.reused||0} cảnh đã được dùng lại từ kết quả trước.`});
 }
 async function open(id,{serverOnly=false}={}){
  const token=++epoch;clearTimeout(saveTimer);clearTimeout(pollTimer);loading=true;controls();
  try{
   let local;try{const all=(await records()).filter(r=>r.id===id);local=all.find(r=>r.tabId===tabId)||all.sort((a,b)=>b.updatedAt-a.updatedAt)[0]}catch(_){}
   let saved;try{saved=(await api(`/api/motion/threads-projects/${id}`)).project}catch(e){if(e.status!==404)throw e}
   if(token!==epoch)return;
   if(!saved&&!local)throw Error('Không tìm thấy dự án này.');
   const useLocal=!serverOnly&&local?.dirty;
   let data=useLocal?local.data:await hydrate(saved,local);if(token!==epoch)return;
   current={id,revision:useLocal?local.revision:saved.revision,title:(useLocal?local.title:saved.title)||defaultTitle};dirty=!!useLocal;conflict=!!(useLocal&&saved&&local.revision!==saved.revision);job=saved?.job||null;
   $('tcSaveProject').hidden=true;$('tcResumeJob').hidden=true;core().restore(data);remember(id);loading=false;controls();
   if(conflict)label('Bản nháp trên máy khác bản máy chủ. Lưu bản sao hoặc tải bản máy chủ.');else if(useLocal){label('Đã khôi phục bản nháp trên máy.');saveTimer=setTimeout(()=>flush().catch(problem),1000)}else{label('Đã mở dự án từ máy chủ');await saveLocal()}
   if(active(job)){showJob(job);schedulePoll()}else if(job&&['failed','cancelled'].includes(job.status))showJob(job);
  }finally{if(token===epoch){loading=false;controls()}}
 }
 function schedulePoll(){clearTimeout(pollTimer);if(active(job))pollTimer=setTimeout(poll,1400)}
 async function poll(){const id=job?.id,projectId=current?.id,token=epoch;if(!id)return;try{const data=await api(`/api/motion/threads-jobs/${id}`);if(token!==epoch||current?.id!==projectId)return;showJob(data.job);if(active(job))schedulePoll();else{
    const p=(await api(`/api/motion/threads-projects/${projectId}`)).project;if(token!==epoch)return;
    const snapshot=core().snapshot(),dataView=await hydrate(p,{data:snapshot});current.revision=p.revision;dirty=false;core().restore(dataView);showJob(data.job);await saveLocal();label('Kết quả đã lưu trong dự án');
   }}catch(e){if(token===epoch){problem(e);$('tcResumeJob').hidden=false;label('Mất kết nối theo dõi. Bấm Theo dõi lại; tác vụ trên máy chủ vẫn có thể đang chạy.')}}}
 async function start(kind){if(loading||active(job))return;try{
   starting=true;controls();await flush();
   if(!current?.revision)throw Error('Lưu dự án lên máy chủ trước khi xử lý.');
   const data=await api(`/api/motion/threads-projects/${current.id}/jobs`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,revision:current.revision})});showJob(data.job);await saveLocal();if(active(job))schedulePoll();else{job={...job,status:'running'};await poll()}
  }catch(e){problem(e)}finally{starting=false;controls()}}
 async function newProject(snapshot=null){
  clearTimeout(pollTimer);epoch++;
  current={id:fresh(),revision:0,title:snapshot?.title?`${snapshot.title} · bản sao`:defaultTitle};
  job=null;conflict=false;dirty=Boolean(snapshot);generation++;
  const data=snapshot?.data||{scenes:[],background:null,voice:window.QTBVoiceCatalog.defaultVoice,width:92,top:12};
  for(const s of data.scenes){s.assetId=null;s.voiceUrl='';s.seconds=6}
  if(data.background)data.background.assetId=null;
  delete data.output;
  core().restore(data);remember(current.id);controls();
  if(dirty){await saveLocal();await flush()}
  else label('Bản nháp tự lưu khi có chỉnh sửa.');
 }
 async function install(){if(!core())return setTimeout(install,80);loading=true;controls();window.QTBThreadsProjects={start};
  window.addEventListener('qtb:threads-edit',changed);
  $('tcSaveProject').onclick=()=>flush().catch(problem);
  $('tcStartAnother').onclick=async()=>{
   if(loading||starting||active(job))return;
   try{await saveLocal();await flush();await newProject();$('tcBackground').value='';$('tcBackground').focus()}catch(e){problem(e)}
  };
  $('tcSaveCopy').onclick=()=>newProject({title:current.title,data:core().snapshot()}).catch(problem);
  $('tcLoadServer').onclick=()=>{if(confirm('Bỏ thay đổi chưa đồng bộ ở tab này và mở bản máy chủ?'))open(current.id,{serverOnly:true}).catch(problem)};
  $('tcCancelJob').onclick=async()=>{try{const d=await api(`/api/motion/threads-jobs/${job.id}/cancel`,{method:'POST'});showJob(d.job);schedulePoll();if(!active(job))await poll()}catch(e){problem(e)}};
  $('tcRetryJob').onclick=()=>start(job.kind);$('tcResumeJob').onclick=()=>{if(job)poll();else open(current.id).catch(problem)};
  window.addEventListener('pagehide',()=>{clearTimeout(pollTimer);saveLocal().catch(()=>{})});window.addEventListener('pageshow',()=>schedulePoll());
  try{const projects=await projectsForOwner();let id=new URL(location.href).searchParams.get('project');try{if(!valid(id))id=localStorage.getItem('qtbThreadsCurrent:'+ownerKey)}catch(_){}loading=false;if(valid(id)){try{await open(id)}catch(e){if(e.status===401)throw e;await newProject()}}else if(projects.length)await open(projects[0].id);else await newProject()}
  catch(e){loading=false;controls();label(e.status===401?'Đăng nhập để lưu và khôi phục dự án.':'Chưa kết nối kho dự án. Tải lại trang để khôi phục.');problem(e)}
 }
 install();
})();
