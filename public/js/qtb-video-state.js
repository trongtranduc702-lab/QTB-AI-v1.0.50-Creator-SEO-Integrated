(function(global){
  'use strict';
  const DB='qtb_media_state_v1', STORE='files', KEY='current-video-file';
  function openDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE)};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
  async function putFile(file){if(!file)return false;const db=await openDb();await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(file,KEY);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close();return true}
  async function getFile(){try{const db=await openDb();const file=await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly');const r=tx.objectStore(STORE).get(KEY);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error)});db.close();return file}catch(_){return null}}
  async function clearFile(){try{const db=await openDb();await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(KEY);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});db.close()}catch(_){}}
  function readMeta(){try{return JSON.parse(localStorage.getItem('qtb_current_video_v1')||'null')}catch(_){return null}}
  function writeMeta(meta){try{localStorage.setItem('qtb_current_video_v1',JSON.stringify(meta));return true}catch(_){return false}}
  async function saveLocal(file,source){await putFile(file);const meta={url:'',name:file.name||'video.mp4',type:file.type||'video/mp4',size:file.size||0,source:source||'Thiết bị',localFile:true,savedAt:Date.now()};writeMeta(meta);return meta}
  async function resolveCurrent(){const meta=readMeta();if(meta?.url)return {meta,file:null,url:meta.url};if(meta?.localFile){const file=await getFile();if(file)return {meta:{...meta,name:meta.name||file.name},file,url:URL.createObjectURL(file)}}return {meta,file:null,url:''}}
  global.QTBVideoState=Object.freeze({saveLocal,resolveCurrent,readMeta,writeMeta,clearFile,getFile});
})(window);
