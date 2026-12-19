/* Sequential job watching and short-lived shared list reads. No submit retries. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else{const api=factory();root.QTBJobWatch=api;root.QTBJobReads=api.reads()}})(typeof window==='undefined'?globalThis:window,()=>{
'use strict';
function classify(s){if(['done','completed','success'].includes(s))return'done';if(['failed','error'].includes(s))return'failed';if(['cancelled','canceled'].includes(s))return'cancelled';if(['queued','pending'].includes(s))return'queued';if(['running','processing','starting'].includes(s))return'running';return'reconnecting'}
function reads({fetcher=(...args)=>fetch(...args),now=()=>Date.now()}={}){
 const cache=new Map(),pending=new Map();
 function json(url,{ttl=3500}={}){
  const c=cache.get(url);if(c&&now()-c.at<ttl)return Promise.resolve(c.value);
  if(pending.has(url))return pending.get(url);
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),12000);
  const p=fetcher(url,{cache:'no-store',signal:abort.signal}).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);const value=await r.json();if(value.success===false)throw Error('Request failed');cache.set(url,{at:now(),value});if(cache.size>40)cache.delete(cache.keys().next().value);return value}).finally(()=>{clearTimeout(timer);pending.delete(url)});
  pending.set(url,p);return p;
 }
 return {json,clear:()=>cache.clear()};
}
function create({url,onState,onTerminal=()=>{},fetcher=(...a)=>fetch(...a),doc=document,win=window,nav=navigator,delay=2500,maxDelay=20000,timers={set:setTimeout,clear:clearTimeout}}){
 let stopped=false,busy=false,timer=0,abort=null,failures=0,generation=0;
 const available=()=>!doc.hidden&&nav.onLine!==false;
 function schedule(ms){timers.clear(timer);if(!stopped&&available())timer=timers.set(tick,ms)}
 function stop(){stopped=true;generation++;timers.clear(timer);abort?.abort();doc.removeEventListener('visibilitychange',wake);win.removeEventListener('online',wake);win.removeEventListener('offline',wake);win.removeEventListener('pagehide',pause);win.removeEventListener('pageshow',wake)}
 function pause(){generation++;timers.clear(timer);abort?.abort()}
 function wake(){if(stopped)return;if(!available()){pause();if(nav.onLine===false)onState('offline',{});return}if(!busy)tick();else schedule(delay)}
 async function tick(){
  if(stopped||busy||!available())return;
  busy=true;const token=++generation;abort=new AbortController();const timeout=timers.set(()=>abort.abort(),12000);let wait=delay;
  try{const r=await fetcher(url,{cache:'no-store',signal:abort.signal});if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;throw e}const raw=await r.json();if(raw.success===false)throw Error('Unavailable');const d=raw.job||raw;
   if(stopped||token!==generation)return;
   failures=0;const state=classify(d.status);onState(state,d);
   if(['done','failed','cancelled'].includes(state)){stop();onTerminal(state,d);return}
   if(state==='queued')wait=4000;
  }catch(e){if(!stopped&&token===generation){failures++;wait=Math.min(maxDelay,delay*2**Math.min(failures,4));onState(nav.onLine===false?'offline':([401,403,404,410].includes(e.status)?'unavailable':'reconnecting'),{httpStatus:e.status})}}
  finally{timers.clear(timeout);busy=false;if(!stopped)schedule(wait)}
 }
 doc.addEventListener('visibilitychange',wake);win.addEventListener('online',wake);win.addEventListener('offline',wake);win.addEventListener('pagehide',pause);win.addEventListener('pageshow',wake);
 wake();return {stop,retry:wake};
}
function upload(url,body,onProgress,{XHR=XMLHttpRequest,doc=document,base=location.href==='about:srcdoc'?document.baseURI:location.href}={}){
 return new Promise((resolve,reject)=>{
  const destination=new URL(url,base);if(destination.origin!==new URL(base).origin){reject(Error('Upload must be same-origin'));return}
  const xhr=new XHR();xhr.open('POST',destination.href);xhr.timeout=30*60*1000;
  const token=doc.cookie.split(';').map(v=>v.trim()).find(v=>v.startsWith('qtb.csrf='))?.slice('qtb.csrf='.length);
  if(token)xhr.setRequestHeader('X-QTB-CSRF',decodeURIComponent(token));
  xhr.upload.onprogress=e=>{if(e.lengthComputable&&e.total>0)onProgress(Math.min(100,Math.round(e.loaded/e.total*100)))};
  xhr.onload=()=>resolve({status:xhr.status,ok:xhr.status>=200&&xhr.status<300,json:async()=>JSON.parse(xhr.responseText)});
  xhr.onerror=xhr.ontimeout=xhr.onabort=()=>reject(Error('Upload connection interrupted'));xhr.send(body);
 });
}
return {classify,reads,create,upload};
});
