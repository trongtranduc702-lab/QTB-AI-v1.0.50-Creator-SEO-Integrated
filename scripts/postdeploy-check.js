#!/usr/bin/env node
"use strict";
const base=String(process.env.QTB_HEALTH_URL||process.argv[2]||"").replace(/\/$/,"");
if(!base){console.error("❌ Cần QTB_HEALTH_URL, ví dụ https://staging.example.com");process.exit(2);}
async function main(){
  const h=await fetch(base+"/healthz",{headers:{"user-agent":"QTB-PostDeploy/2.43"}}); if(!h.ok) throw new Error(`healthz HTTP ${h.status}`);
  const b=await fetch(base+"/api/build-info",{headers:{"user-agent":"QTB-PostDeploy/2.43"}}); if(!b.ok) throw new Error(`build-info HTTP ${b.status}`);
  const info=await b.json(); const expected=process.env.QTB_EXPECT_VERSION||require("../package.json").version;
  if(info.version!==expected) throw new Error(`Version đang chạy ${info.version}, mong đợi ${expected}`);
  console.log(`✅ Post-deploy OK: ${info.environment} ${info.version} build=${info.buildId}`);
}
main().catch(e=>{console.error("❌ Post-deploy failed:",e.message);process.exit(1);});
