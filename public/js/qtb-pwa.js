(()=>{
  if('serviceWorker' in navigator){addEventListener('load',()=>navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{}),{once:true});}
  const tune=()=>{
    document.querySelectorAll('img:not([loading])').forEach((img,i)=>{if(i>1) img.loading='lazy'; img.decoding='async';});
    document.querySelectorAll('video:not([preload])').forEach(v=>{v.preload=v.autoplay?'metadata':'none';});
  };
  document.readyState==='loading'?document.addEventListener('DOMContentLoaded',tune,{once:true}):tune();
  let deferred=null;
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferred=e;document.documentElement.classList.add('pwa-installable');});
  window.QTBPWA={install:async()=>{if(!deferred)return false;deferred.prompt();const r=await deferred.userChoice;deferred=null;return r.outcome==='accepted';}};
})();
