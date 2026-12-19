(() => {
 'use strict';
 if(location.pathname==='/threads.html')return;
 const box=document.createElement('a');box.hidden=true;box.setAttribute('aria-live','polite');box.style.cssText='position:fixed;left:12px;bottom:18px;z-index:1005;max-width:min(310px,calc(100vw - 100px));padding:10px 14px;border-radius:10px;background:#211b38;color:#fff;border:1px solid #8874b8;font:13px/1.5 system-ui;text-decoration:none;box-shadow:0 3px 16px #0005';
 (document.body||document.documentElement).append(box);let timer,previous=null;
 async function poll(){clearTimeout(timer);if(document.hidden){timer=setTimeout(poll,5000);return}
  try{const response=await fetch('/api/motion/threads-jobs/active',{cache:'no-store'});if(!response.ok){box.hidden=true;return}const data=await response.json();const job=data.jobs?.[0];if(job){previous=job;box.href='/threads.html?project='+encodeURIComponent(job.projectId);box.textContent=`Threads City · ${job.status==='queued'?'đang chờ':job.kind==='voice'?`giọng ${job.current}/${job.total}`:job.kind==='read'?`nhận chữ ${job.current}/${job.total}`:'đang xuất video'} · mở dự án`;box.hidden=false}else if(previous){box.href='/threads.html?project='+encodeURIComponent(previous.projectId);box.textContent='Tác vụ Threads đã kết thúc · mở xem kết quả';box.hidden=false;previous=null}else box.hidden=true}catch(_){/* A connection failure is not completion. */}
  timer=setTimeout(poll,5000);
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});window.addEventListener('pagehide',()=>clearTimeout(timer));poll();
})();
