#!/usr/bin/env node
'use strict';
const {spawnSync}=require('child_process');
const pkg=require('../package.json');
const mode=String(process.argv[2]||'production');
const npm=process.platform==='win32'?'npm.cmd':'npm';
async function request(url,{method='GET',token='',body=null,timeoutMs=8000}={}){
  const c=new AbortController(); const t=setTimeout(()=>c.abort(),timeoutMs);
  try{ const r=await fetch(url,{method,headers:{...(token?{'x-qtb-deploy-token':token}:{}),'content-type':'application/json'},body:body?JSON.stringify(body):undefined,signal:c.signal}); let data={}; try{data=await r.json()}catch{} return {ok:r.ok,status:r.status,data}; } finally{clearTimeout(t)}
}
function run(cmd,args,env={}){const r=spawnSync(cmd,args,{stdio:'inherit',shell:process.platform==='win32',env:{...process.env,...env}});if(r.status!==0)process.exit(r.status||1);}
(async()=>{
  console.log(`[rolling] QTB.AI ${pkg.version} ${mode}`);
  run(npm,['run','release:v10200']);
  if(mode==='production') run(process.execPath,['scripts/dr-backup.js','create'],{NODE_ENV:'production'});
  const old=String(process.env.QTB_OLD_NODE_URL||'').replace(/\/+$/,''); const token=String(process.env.QTB_DEPLOY_TOKEN||'');
  if(old&&token){
    const d=await request(old+'/internal/lifecycle/v1/drain',{method:'POST',token,body:{reason:`rolling-${pkg.version}`}});if(!d.ok)throw new Error(`Không drain được node cũ (${d.status}).`);console.log('[rolling] old node draining');
    const drainDeadline=Date.now()+Math.max(30000,Number(process.env.QTB_ROLLING_DRAIN_TIMEOUT_MS||600000)||600000); let drained=false;
    while(Date.now()<drainDeadline){const st=await request(old+'/internal/lifecycle/v1/status',{token,timeoutMs:4000});const j=st.data?.jobs||{};const pending=Number(j.media?.active||0)+Number(j.media?.queued||0)+Number(j.vietsub?.active||0)+Number(j.vietsub?.queued||0);if(st.ok&&pending===0){drained=true;break;}await new Promise(r=>setTimeout(r,1000));}
    if(!drained)throw new Error('Node cũ chưa drain hết job trước timeout; hủy deploy để tránh mất job.');
    console.log('[rolling] old node drained');
  }
  const cmd=process.env.PRODUCTION_DEPLOY_COMMAND; if(cmd){const r=spawnSync(cmd,{stdio:'inherit',shell:true,env:{...process.env,QTB_RELEASE:pkg.version}});if(r.status!==0)process.exit(r.status||1);}
  const ready=String(process.env.QTB_NEW_READY_URL||'');
  if(ready){let ok=false;for(let i=0;i<30;i++){try{const r=await request(ready,{timeoutMs:3000});if(r.ok&&r.data?.ready!==false){ok=true;break}}catch{} await new Promise(r=>setTimeout(r,1000));} if(!ok)throw new Error('Node mới không ready sau deploy. Giữ node cũ ngoài vòng nhận job và kiểm tra release.'); console.log('[rolling] new node ready');}
  console.log('✅ Rolling deploy gate hoàn tất.');
})().catch(e=>{console.error('❌',e.message||e);process.exit(1)});
