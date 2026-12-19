#!/usr/bin/env node
"use strict";
const {spawnSync}=require("child_process"), fs=require("fs"), path=require("path");
const envName=String(process.argv[2]||"").toLowerCase();
if(!["staging","production"].includes(envName)){console.error("Dùng: node scripts/deploy-pipeline.js staging|production");process.exit(2);}
const root=path.join(__dirname,".."); const pkg=require("../package.json");
function run(cmd,args,extra={}){console.log(`\n> ${cmd} ${args.join(" ")}`);const r=spawnSync(cmd,args,{cwd:root,stdio:"inherit",shell:process.platform==="win32",env:{...process.env,...extra}});if(r.status!==0)process.exit(r.status||1);}
run(process.platform==="win32"?"npm.cmd":"npm",["run","ci"]);
run(process.execPath,["scripts/migrate-db.js","--check"]);
if(envName==="production"){ run(process.platform==="win32"?"npm.cmd":"npm",["run","check:env"],{NODE_ENV:"production"}); run(process.execPath,["scripts/dr-backup.js","create"],{NODE_ENV:"production"}); }
const command=process.env[envName==="production"?"PRODUCTION_DEPLOY_COMMAND":"STAGING_DEPLOY_COMMAND"];
const manifest={version:pkg.version,environment:envName,createdAt:new Date().toISOString(),gitSha:process.env.QTB_GIT_SHA||process.env.GITHUB_SHA||null,deployCommandConfigured:!!command};
fs.mkdirSync(path.join(root,"release"),{recursive:true}); fs.writeFileSync(path.join(root,"release",`manifest-${envName}.json`),JSON.stringify(manifest,null,2));
if(!command){console.log(`\n✅ ${envName} release gate PASS. Chưa chạy hosting deploy vì chưa đặt ${envName==="production"?"PRODUCTION_DEPLOY_COMMAND":"STAGING_DEPLOY_COMMAND"}.`);process.exit(0);}
console.log("\n> chạy deploy command đã cấu hình");const r=spawnSync(command,{cwd:root,stdio:"inherit",shell:true,env:{...process.env,QTB_ENVIRONMENT:envName,QTB_RELEASE:pkg.version}});if(r.status!==0)process.exit(r.status||1);
console.log("✅ Deploy command hoàn tất. Chạy npm run postdeploy:check với QTB_HEALTH_URL để xác minh release đang phục vụ.");
