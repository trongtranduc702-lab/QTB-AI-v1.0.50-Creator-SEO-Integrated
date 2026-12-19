(()=>{
  let enabled=false, crash=true, performance=true;
  const safeSend=async(category,name,meta={})=>{if(!enabled)return;try{await fetch('/api/v8/telemetry/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({category,name,meta})});}catch(_){}};
  fetch('/api/v8/telemetry/preferences',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(!d?.prefs)return;enabled=!!d.prefs.enabled;crash=d.prefs.crash!==false;performance=d.prefs.performance!==false;if(enabled&&performance&&window.performance){const nav=performance.getEntriesByType?.('navigation')?.[0];if(nav)safeSend('performance','page.navigation',{route:location.pathname,domContentLoadedMs:Math.round(nav.domContentLoadedEventEnd||0),loadMs:Math.round(nav.loadEventEnd||0)});}}).catch(()=>{});
  window.addEventListener('error',e=>{if(!enabled||!crash)return;fetch('/api/v8/telemetry/crash',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'WindowError',error:String(e.message||'Client error').slice(0,240),stack:String(e.error?.stack||'').slice(0,2400),route:location.pathname})}).catch(()=>{})});
  window.addEventListener('unhandledrejection',e=>{if(!enabled||!crash)return;const reason=e.reason;fetch('/api/v8/telemetry/crash',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'UnhandledRejection',error:String(reason?.message||reason||'Promise rejected').slice(0,240),stack:String(reason?.stack||'').slice(0,2400),route:location.pathname})}).catch(()=>{})});
  window.QTBTelemetry={event:safeSend};
})();
