(()=>{
  const API='/api/storage-transfer';
  const storageKey=file=>`qtb.upload.${file.name}:${file.size}:${file.lastModified||0}`;
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,Number(n)||0));
  async function json(res){const d=await res.json().catch(()=>({}));if(!res.ok||d.success===false)throw new Error(d.error||`HTTP ${res.status}`);return d;}
  async function sha256(blob){if(!crypto?.subtle)return'';const b=await blob.arrayBuffer();const h=await crypto.subtle.digest('SHA-256',b);return[...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,'0')).join('')}
  async function request(url,init={},tries=4){let last;for(let i=0;i<tries;i++){try{return await fetch(url,init)}catch(e){last=e;if(init.signal?.aborted)throw e;await sleep(Math.min(5000,400*Math.pow(2,i)))} }throw last}
  function adaptiveChunkSize(file,requested){if(requested)return clamp(requested,1024*1024,32*1024*1024);const size=Number(file?.size||0);if(size>=2*1024*1024*1024)return 24*1024*1024;if(size>=512*1024*1024)return 16*1024*1024;return 8*1024*1024}
  function adaptiveConcurrency(requested){if(requested)return Math.round(clamp(requested,1,6));const type=String(navigator.connection?.effectiveType||'').toLowerCase();if(type.includes('2g'))return 1;if(type.includes('3g'))return 2;return 4}
  async function create(file,{chunkSize=8*1024*1024,fileSha256=''}={}){
    const cached=localStorage.getItem(storageKey(file));
    if(cached){try{const r=await request(`${API}/sessions/${encodeURIComponent(cached)}`,{cache:'no-store'});if(r.ok){const d=await r.json();if(d.success&&d.session?.status!=='cancelled'&&Number(d.session?.size)===file.size)return d.session}}catch(_){}localStorage.removeItem(storageKey(file));}
    const body={name:file.name,size:file.size,mime:file.type||'application/octet-stream',chunkSize};if(fileSha256)body.sha256=fileSha256;
    const d=await json(await request(`${API}/sessions`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
    if(d.session?.id)localStorage.setItem(storageKey(file),d.session.id);return d.session;
  }
  async function putChunk(file,session,index,{signal,maxRetries=4}={}){
    const start=index*session.chunkSize,end=Math.min(file.size,start+session.chunkSize),blob=file.slice(start,end),hash=await sha256(blob);let last;
    for(let attempt=0;attempt<maxRetries;attempt++){
      try{const r=await request(`${API}/sessions/${encodeURIComponent(session.id)}/chunks/${index}`,{method:'PUT',body:blob,signal,headers:hash?{'x-chunk-sha256':hash}:{}});await json(r);return{index,start,end,bytes:end-start}}catch(e){last=e;if(signal?.aborted)throw e;await sleep(Math.min(6000,500*Math.pow(2,attempt)))}
    }
    throw last;
  }
  async function upload(file,{signal,onProgress,chunkSize,checksumFile=false,maxRetries=4,concurrency}={}){
    if(!(file instanceof Blob))throw new Error('File upload không hợp lệ.');
    const actualChunkSize=adaptiveChunkSize(file,chunkSize),fullHash=checksumFile?await sha256(file):'';let session=await create(file,{chunkSize:actualChunkSize,fileSha256:fullHash});
    if(session.status==='complete'&&session.ref){onProgress?.({percent:100,receivedBytes:file.size,totalBytes:file.size,resumed:true,deduped:true,speedBps:0,etaSeconds:0});return session;}
    const received=new Set((session.received||[]).map(Number)),missing=[];for(let i=0;i<session.totalChunks;i++)if(!received.has(i))missing.push(i);
    let doneBytes=Math.max(0,Number(session.receivedBytes||0));if(!doneBytes&&received.size){for(const i of received)doneBytes+=Math.min(session.chunkSize,Math.max(0,file.size-i*session.chunkSize));}
    const started=performance.now(),workers=Math.min(adaptiveConcurrency(concurrency),Math.max(1,missing.length));let cursor=0,active=0;
    const report=(extra={})=>{const elapsed=Math.max(.05,(performance.now()-started)/1000),speed=Math.max(0,(doneBytes-Math.max(0,Number(session.receivedBytes||0)))/elapsed),left=Math.max(0,file.size-doneBytes);onProgress?.({percent:Math.min(100,Math.round(doneBytes/file.size*100)),receivedBytes:doneBytes,totalBytes:file.size,resumed:received.size>0,active,concurrency:workers,speedBps:speed,etaSeconds:speed>0?Math.ceil(left/speed):null,...extra});};
    report({starting:true});
    async function worker(){while(true){if(signal?.aborted)throw new DOMException('Upload cancelled','AbortError');const at=cursor++;if(at>=missing.length)return;const index=missing[at];active++;report({index,totalChunks:session.totalChunks});try{const out=await putChunk(file,session,index,{signal,maxRetries});doneBytes+=out.bytes;received.add(index);report({index,totalChunks:session.totalChunks});}finally{active=Math.max(0,active-1)}}}
    await Promise.all(Array.from({length:workers},()=>worker()));
    const done=await json(await request(`${API}/sessions/${encodeURIComponent(session.id)}/complete`,{method:'POST',headers:{'content-type':'application/json'},body:'{}',signal}));
    // Keep the completed session id in localStorage. Re-selecting the same file can reuse
    // the server-side ref for 48h instead of uploading the whole source again.
    localStorage.setItem(storageKey(file),session.id);report({percent:100,receivedBytes:file.size,totalBytes:file.size,etaSeconds:0,active:0});return{...session,...done,status:'complete',ref:done.ref};
  }
  async function cancel(fileOrSession){const id=typeof fileOrSession==='string'?fileOrSession:localStorage.getItem(storageKey(fileOrSession));if(!id)return false;try{const r=await request(`${API}/sessions/${encodeURIComponent(id)}`,{method:'DELETE'});if(r.status===409)return false;}finally{if(typeof fileOrSession!=='string')localStorage.removeItem(storageKey(fileOrSession));}return true}
  window.QTBResumableUpload={upload,cancel,sha256,storageKey,adaptiveChunkSize,adaptiveConcurrency};
})();
