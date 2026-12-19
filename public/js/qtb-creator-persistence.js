(() => {
 'use strict';
 const $=id=>document.getElementById(id),fresh=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
 const core=()=>window.QTBCreatorCore;let adapter,ownerKey='',revision=0,ready=false,loading=true,dirty=false,conflict=false,saving=null,timer=0,localTimer=0,generation=0,lastFingerprint='',lastAttemptId='',localOK=false,blocked=false,pending=null,missingFiles=false,missingManifest=null;
 let bindings=new WeakMap(),renderBindings=new Map(),renderAsset=null,dbPromise,tabId;const fileKeys=new WeakMap(),storedFiles=new Set();
 try{tabId=sessionStorage.getItem('qtbCreatorTabV123')||fresh();sessionStorage.setItem('qtbCreatorTabV123',tabId)}catch(_){tabId=fresh()}
 async function api(url,init){const r=await fetch(url,{cache:'no-store',...init});const data=await r.json().catch(()=>({}));if(!r.ok||!data.success){const e=Error(data.error||'Chưa kết nối được máy chủ.');e.status=r.status;e.code=data.code;throw e}return data}
 const json=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 function label(text){adapter?.label(text);const b=$('creatorSaveCopy'),c=$('creatorLoadServer');if(b)b.hidden=!conflict;if(c)c.hidden=!conflict;}
 function database(){return dbPromise||(dbPromise=new Promise((resolve,reject)=>{const r=indexedDB.open('qtb-creator-projects-v123',2);r.onupgradeneeded=()=>{for(const name of ['drafts','files'])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name,{keyPath:'key'})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('Không lưu được tệp trên trình duyệt.'))}))}
 async function records(){const db=await database();const drafts=await new Promise((resolve,reject)=>{const tx=db.transaction('drafts'),r=tx.objectStore('drafts').getAll();r.onsuccess=()=>resolve(r.result.filter(v=>v.ownerKey===ownerKey&&v.id===adapter.projectId));r.onerror=()=>reject(r.error)});
  for(const draft of drafts){async function entry(e){if(!e?.fileKey)return e;const saved=await new Promise((resolve,reject)=>{const tx=db.transaction('files'),r=tx.objectStore('files').get(e.fileKey);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});if(!saved||saved.ownerKey!==ownerKey||saved.id!==draft.id)return {...e,file:null};storedFiles.add(saved.key);fileKeys.set(saved.file,new Map([[draft.id,saved.key]]));return {...e,file:saved.file}}
   if(draft.files){for(const slot of ['source','reference','quick'])draft.files[slot]=await entry(draft.files[slot]);draft.files.media=await Promise.all((draft.files.media||[]).map(entry))}
  }return drafts;
 }
 async function put(record){const db=await database(),newFiles=[],files={...(record.files||{})};function entry(e){if(!e?.file)return e;let keys=fileKeys.get(e.file);if(!keys){keys=new Map();fileKeys.set(e.file,keys)}let key=keys.get(record.id);if(!key){key=`${ownerKey}:${record.id}:${fresh()}`;keys.set(record.id,key)}if(!storedFiles.has(key))newFiles.push({key,ownerKey,id:record.id,file:e.file});return {fileKey:key,asset:e.asset||null}}
  for(const slot of ['source','reference','quick'])files[slot]=entry(files[slot]);files.media=(files.media||[]).map(entry);
  await new Promise((resolve,reject)=>{const tx=db.transaction(['drafts','files'],'readwrite');for(const f of newFiles)tx.objectStore('files').put(f);tx.objectStore('drafts').put({...record,files});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});for(const f of newFiles)storedFiles.add(f.key);
 }
 function fileEntry(file){return file?{file,asset:bindings.get(file)||null}:null}
 function capture(){const f=core().projectFiles(),entry=(file,asset)=>fileEntry(file)||(missingFiles&&asset?{file:null,asset}:null);return {source:entry(f.source,missingManifest?.source),reference:entry(f.reference,missingManifest?.reference),quick:entry(f.quick,missingManifest?.quick),media:f.media.map((file,i)=>entry(file,missingManifest?.media?.[i])),sourceId:f.sourceId,renderAsset:renderBindings.get(f.sourceId)||renderAsset}}
 function fingerprint(snap,files){const meta=e=>e?.file?{name:e.file.name,size:e.file.size,lastModified:e.file.lastModified,type:e.file.type}:null;return JSON.stringify([adapter.getName(),snap.data,{source:meta(files.source),reference:meta(files.reference),quick:meta(files.quick),media:files.media.map(meta),sourceId:files.sourceId}])}
 async function saveLocal(snap=adapter.snapshot('emergency'),files=capture(),extra={}){
  if(!ownerKey||blocked)return false;try{await put({key:`${ownerKey}:${adapter.projectId}:${tabId}`,ownerKey,id:adapter.projectId,tabId,revision,name:adapter.getName(),snapshot:snap,files,dirty,lastAttemptId,updatedAt:Date.now(),...extra});localOK=true;return true}catch(_){localOK=false;return false}
 }
 function frozen(value){return JSON.parse(JSON.stringify(value))}
 async function write(snap,name,baseRevision,id=fresh()){
  lastAttemptId=id;pending={snap,name,baseRevision,id};await saveLocal(undefined,undefined,{lastAttemptId:id});
  const data=await api('/api/video60/project/save',json({projectId:adapter.projectId,name,snapshot:snap,baseRevision,saveId:id}));revision=data.revision;pending=null;return data;
 }
 async function upload(entry){if(!entry)return null;if(entry.asset)return entry.asset;if(!entry.file)throw Error('Thiếu tệp dự án. Mở lại khi có mạng để khôi phục.');
  const sourceRef=entry.file===core().state.sourceFile?await core().ensureSourceUploaded():null;const done=sourceRef?{ref:sourceRef}:await window.QTBResumableUpload.upload(entry.file);
  const data=await api(`/api/video60/project/${adapter.projectId}/files/import`,json({sourceRef:done.ref,name:entry.file.name,lastModified:entry.file.lastModified}));entry.asset=data.asset;bindings.set(entry.file,data.asset);return data.asset;
 }
 async function flush(){
  clearTimeout(timer);if(saving){await saving;if(dirty&&!conflict)return flush();return}
  if(!ready||blocked)throw Error('Chưa xác minh quyền mở dự án. Kết nối mạng rồi tải lại trang.');if(missingFiles)throw Error('Chưa tải đủ tệp dự án. Bấm Mở lại tệp khi có mạng trước khi lưu máy chủ.');if(conflict)throw Error('Có bản mới trên máy chủ. Lưu bản sao hoặc tải bản máy chủ.');if(!dirty)return;
  const version=generation,snap=frozen(adapter.snapshot('autosave')),files=capture(),name=adapter.getName();
  saving=(async()=>{
   await saveLocal(snap,files);label(localOK?'Đã lưu trên máy · đang đồng bộ tệp…':'Đang lưu máy chủ · trình duyệt chưa lưu được tệp…');
   try{
    // A lost acknowledgement is replayed with the exact same payload/id before newer edits.
    if(pending)await write(pending.snap,pending.name,pending.baseRevision,pending.id);
    if(revision===0){const initial=frozen(snap);initial.data.projectFiles=null;initial.data.mediaPending=!!(files.source||files.reference||files.quick||files.media.length);await write(initial,name,0)}
    const manifest={version:1,source:await upload(files.source),reference:await upload(files.reference),quick:await upload(files.quick),media:[] ,renderSource:null};
    for(const entry of files.media){if(!entry)throw Error('Có B-roll bị thiếu. Mở lại bản máy chủ trước khi lưu.');manifest.media.push(await upload(entry))}
    if(files.sourceId){let asset=renderBindings.get(files.sourceId);if(!asset){const d=await api(`/api/video60/project/${adapter.projectId}/files/import`,json({sourceId:files.sourceId}));asset=d.asset;renderBindings.set(files.sourceId,asset)}manifest.renderSource=asset;files.renderAsset=asset;renderAsset=asset}
    // Do not carry a render source from a different/cleared storyboard.
    snap.data.projectFiles=manifest;snap.data.mediaPending=false;
    await write(snap,name,revision);dirty=generation!==version;lastFingerprint=dirty?lastFingerprint:fingerprint(adapter.snapshot(),capture());
    await saveLocal(adapter.snapshot('emergency'),capture());label(dirty?'Đang lưu thay đổi tiếp…':'Đã lưu đầy đủ lên máy chủ');
   }catch(e){if(e.status===409){conflict=true;label('Có bản khác trên máy chủ · bản nháp của bạn vẫn được giữ.')}else label(localOK?'Đã lưu trên máy · chưa đồng bộ máy chủ. Bấm Lưu lại khi có mạng.':'Chưa lưu được tệp trên máy hoặc máy chủ. Giữ trang mở và thử Lưu lại.');throw e}
  })();
  try{await saving}finally{saving=null}
  if(dirty&&!conflict)return flush();
 }
 function changed(){if(loading||!ready||blocked)return;const snap=adapter.snapshot('emergency'),files=capture(),fp=fingerprint(snap,files);if(fp===lastFingerprint)return;lastFingerprint=fp;dirty=true;generation++;label('Đang lưu thay đổi…');clearTimeout(localTimer);localTimer=setTimeout(()=>saveLocal().then(ok=>{if(!saving)label(ok?(missingFiles?'Đã lưu chữ trên máy · tệp còn thiếu; bấm Mở lại tệp.':'Đã lưu trên máy · chờ đồng bộ…'):'Chưa lưu được tệp trên máy. Bấm Lưu ngay khi có mạng.')}),180);clearTimeout(timer);if(!conflict)timer=setTimeout(()=>flush().catch(()=>{}),1000)}
 async function hydrate(record,local){
  const manifest=record.snapshot?.data?.projectFiles,entries=local?.files,files={media:[]};let missing=0;
  async function one(asset,entry){asset=asset||entry?.asset;if(entry?.file&&(!asset||entry.asset?.id===asset.id)){if(entry.asset)bindings.set(entry.file,entry.asset);return entry.file}if(!asset)return null;
   try{const r=await fetch(`/api/video60/project/${adapter.projectId}/files/${asset.id}`,{cache:'no-store'});if(!r.ok)throw Error();const blob=await r.blob(),file=new File([blob],asset.name,{type:asset.mime,lastModified:asset.lastModified||0});bindings.set(file,asset);return file}catch(_){missing++;return null}
  }
  for(const slot of ['source','reference','quick'])files[slot]=await one(manifest?.[slot],entries?.[slot]);
  for(let i=0;i<(manifest?.media?.length||entries?.media?.length||0);i++)files.media.push(await one(manifest?.media?.[i],entries?.media?.[i]));
  renderAsset=manifest?.renderSource||entries?.renderAsset||null;let sourceId='';
  if(!renderAsset&&entries?.sourceId){try{sourceId=(await api(`/api/video60/project/${adapter.projectId}/render-source`,json({sourceId:entries.sourceId}))).sourceId}catch(_){missing++}}
  if(renderAsset){try{sourceId=(await api(`/api/video60/project/${adapter.projectId}/render-source`,json({assetId:renderAsset.id}))).sourceId;renderBindings.set(sourceId,renderAsset)}catch(_){missing++}}
  return {files,sourceId,missing,manifest:manifest||{source:entries?.source?.asset||null,reference:entries?.reference?.asset||null,quick:entries?.quick?.asset||null,media:(entries?.media||[]).map(e=>e?.asset||null)}};
 }
 async function load({serverOnly=false}={}){
  if(loading&&ready)return;if(saving)await saving.catch(()=>{});loading=true;document.querySelector('.v60-wrap').inert=true;clearTimeout(timer);clearTimeout(localTimer);
  let saved=null,local=null;
  try{
   try{const all=await records();local=all.find(v=>v.tabId===tabId)||all.sort((a,b)=>b.updatedAt-a.updatedAt)[0]}catch(_){}
   try{saved=await api('/api/video60/project/'+adapter.projectId)}catch(e){if(![404].includes(e.status)){if([401,403].includes(e.status))throw e;if(!local)throw e}}
   if(!saved&&!local){await core().restoreProjectData({plan:null,projectSettings:{fields:{article:'',brandName:'',trimStart:'0',trimEnd:''},templateId:''}},{media:[]},'');revision=0;dirty=false;loading=false;lastFingerprint=fingerprint(adapter.snapshot(),capture());label('Dự án mới · chọn nguồn để bắt đầu');return}
   const useLocal=!serverOnly&&local?.dirty;
   revision=saved?.revision||local?.revision||0;
   conflict=!!(useLocal&&saved&&local.revision!==saved.revision&&local.lastAttemptId!==saved.lastSaveId);
   const record=useLocal?{snapshot:local.snapshot,name:local.name}:saved||{snapshot:local.snapshot,name:local.name};
   if(!useLocal&&!saved&&serverOnly)throw Error('Không có bản máy chủ để mở.');
   if(useLocal&&!saved)revision=local.revision||0;
   if(useLocal&&saved&&local.lastAttemptId===saved.lastSaveId)revision=saved.revision;
   // Dirty local Files are authoritative, including edits never uploaded.
   let restored;
   if(useLocal){const f=local.files||{};for(const slot of ['source','reference','quick'])if(f[slot]?.asset&&f[slot].file)bindings.set(f[slot].file,f[slot].asset);for(const e of f.media||[])if(e?.file&&e.asset)bindings.set(e.file,e.asset);
    const localRecord={snapshot:{...local.snapshot,data:{...local.snapshot.data,projectFiles:null}}};restored=await hydrate(localRecord,local);
   }else restored=await hydrate(record,local);
   missingFiles=restored.missing>0;missingManifest=restored.manifest;adapter.setName(record.name||'Creator Project');await adapter.restore(record.snapshot,restored.files,restored.sourceId);
   dirty=!!useLocal;generation++;lastAttemptId=local?.lastAttemptId||'';pending=null;lastFingerprint=fingerprint(adapter.snapshot(),capture());
   loading=false;await saveLocal();label(conflict?'Bản nháp khác bản máy chủ · lưu bản sao hoặc tải bản máy chủ.':restored.missing||record.snapshot.data.mediaPending?'Đã mở kịch bản · có tệp chưa tải được. Bấm Mở lại tệp khi có mạng.':useLocal?'Đã khôi phục thay đổi trước khi tab đóng':'Đã mở đầy đủ bản lưu máy chủ');
   if(dirty&&!conflict)timer=setTimeout(()=>flush().catch(()=>{}),1000);
  }finally{loading=false;document.querySelector('.v60-wrap').inert=false}
 }
 async function saveCopy(){
  if(saving)await saving.catch(()=>{});await saveLocal();let target='local-'+crypto.randomUUID();const snap=adapter.snapshot('save-copy'),files=capture();
  // Duplicate committed assets for scene assetId references, then keep the local unsynced draft.
  let base=0;try{const d=await api(`/api/video60/project/${adapter.projectId}/duplicate`,json({name:adapter.getName()+' · bản sao'}));target=d.projectId;base=1}catch(e){if(e.status!==404)throw e}

  snap.projectId=target;await put({key:`${ownerKey}:${target}:${tabId}`,ownerKey,id:target,tabId,revision:base,name:adapter.getName()+' · bản sao',snapshot:snap,files,dirty:true,lastAttemptId:'',updatedAt:Date.now()});
  const url=new URL(location.href);url.searchParams.set('project',target);location.assign(url);
 }

 async function beforeNavigate(){await saveLocal();if(dirty&&!conflict){try{await flush()}catch(_){}}return !dirty||localOK||confirm('Tệp chưa lưu được trên máy hoặc máy chủ. Rời trang có thể mất thay đổi. Tiếp tục?')}
 async function forget(){blocked=true;dirty=false;clearTimeout(timer);clearTimeout(localTimer);const all=await records(),db=await database();const keys=await new Promise((resolve,reject)=>{const tx=db.transaction('files'),r=tx.objectStore('files').getAllKeys();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});await new Promise((resolve,reject)=>{const tx=db.transaction(['drafts','files'],'readwrite');for(const r of all)tx.objectStore('drafts').delete(r.key);for(const key of keys)if(String(key).startsWith(`${ownerKey}:${adapter.projectId}:`))tx.objectStore('files').delete(key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)})}
 function mount(){const host=document.querySelector('.qtb-autosave');if(!host)return;const bar=document.createElement('div');bar.className='creator-recovery-actions';bar.dataset.noDraft='';
  for(const [id,text,fn]of [['creatorRetrySave','Lưu lại',()=>flush()],['creatorReloadFiles','Mở lại tệp',()=>load()],['creatorSaveCopy','Lưu bản sao',saveCopy],['creatorLoadServer','Tải bản máy chủ',async()=>{if(confirm('Bỏ thay đổi ở tab này và mở bản máy chủ?')){pending=null;await load({serverOnly:true})}}]]){const b=document.createElement('button');b.type='button';b.id=id;b.className='qtb-mini-btn';b.textContent=text;b.hidden=id==='creatorSaveCopy'||id==='creatorLoadServer';b.onclick=()=>fn().catch(e=>label(e.message));bar.append(b)}host.parentElement.append(bar);
 }
 async function attach(options){adapter=options;mount();label('Đang xác minh và khôi phục dự án…');try{ownerKey=(await api('/api/video60/project-session')).ownerKey;await load();ready=true;window.dispatchEvent(new CustomEvent('qtb:creator-project-ready'));}
  catch(e){blocked=true;await core().restoreProjectData({plan:null,projectSettings:{fields:{article:'',brandName:''}}},{media:[]},'');label('Chưa mở được dự án: '+e.message+' Kết nối rồi tải lại trang.');return}
  document.addEventListener('input',e=>{if(e.target.closest('.v60-wrap,.qtb-creator-pro'))changed()});document.addEventListener('change',e=>{if(e.target.closest('.v60-wrap,.qtb-creator-pro'))changed()});
  window.addEventListener('pagehide',()=>{clearTimeout(timer);saveLocal().catch(()=>{})});document.addEventListener('visibilitychange',()=>{if(document.hidden)saveLocal().catch(()=>{})});window.addEventListener('online',()=>{if(dirty&&!conflict)flush().catch(()=>{})});
  setInterval(changed,750);
 }
 window.QTBCreatorPersistence={attach,changed,flush,beforeNavigate,saveCopy,forget,reloadFiles:load,get ownerKey(){return ownerKey},get status(){return {ready,loading,dirty,conflict,revision,localOK,missingFiles}},setNameChanged:changed};
})();
