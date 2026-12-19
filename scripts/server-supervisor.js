'use strict';
const {spawn}=require('child_process');
const path=require('path');
const root=path.resolve(__dirname,'..');
let child=null,stopping=false,restartTimer=null;
let crashes=[];
function backoff(){
  const now=Date.now(); crashes=crashes.filter(t=>now-t<5*60*1000); crashes.push(now);
  const n=crashes.length; return Math.min(30000, Math.max(1000, 1000*Math.pow(2,Math.min(n-1,5))));
}
function startServer(){
  if(stopping)return;
  child=spawn(process.execPath,[path.join(root,'server','index.js')],{cwd:root,env:{...process.env,NODE_ENV:process.env.NODE_ENV||'development'},stdio:'inherit',windowsHide:true});
  const born=Date.now(); console.log(`[supervisor] server PID ${child.pid}`);
  child.on('exit',(code,signal)=>{
    child=null; if(stopping)return;
    if(code===98){console.error('[supervisor] Port is already in use.');process.exit(98);return;}
    if(Date.now()-born>10*60*1000) crashes=[];
    const delay=backoff();
    if(crashes.length>=10){console.error('[supervisor] Crash-loop protection: quá nhiều lần restart trong 5 phút. Dừng để tránh vòng lặp.');process.exit(70);return;}
    console.error(`[supervisor] stopped (${signal||code}); restart in ${delay}ms`); restartTimer=setTimeout(startServer,delay);
  });
}
function shutdown(signal){ if(stopping)return; stopping=true; if(restartTimer)clearTimeout(restartTimer); console.log(`[supervisor] ${signal}: graceful stop`); if(!child)return process.exit(0); child.once('exit',()=>process.exit(0)); child.kill('SIGTERM'); setTimeout(()=>{try{child&&child.kill('SIGKILL')}catch{} process.exit(0)},45000).unref(); }
process.on('SIGINT',()=>shutdown('SIGINT')); process.on('SIGTERM',()=>shutdown('SIGTERM')); startServer();
