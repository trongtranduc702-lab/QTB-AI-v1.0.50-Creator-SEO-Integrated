#!/usr/bin/env node
"use strict";
const {spawnSync}=require("child_process"); const backup=require("../server/services/backup-manager");
const apply=process.argv.includes("--apply"); const rows=backup.listBackups(20); const candidate=rows.find(x=>String(x.reason||"").startsWith("pre-migration-")||String(x.reason||"").startsWith("predeploy"))||rows[0];
console.log("QTB.AI rollback plan"); console.log("DB backup:",candidate?`${candidate.name} (${candidate.reason})`:"không có"); console.log("App command:",process.env.ROLLBACK_COMMAND?"đã cấu hình":"chưa cấu hình");
if(!apply){console.log("ℹ️  Chỉ xem kế hoạch. Dùng npm run rollback:apply khi thật sự cần.");process.exit(0);}
if(process.env.QTB_ALLOW_ROLLBACK!=="1"){console.error("❌ Để tránh rollback nhầm, đặt QTB_ALLOW_ROLLBACK=1 trước.");process.exit(2);}
if(candidate){const out=backup.restoreBackup(candidate.name,{confirmation:"RESTORE"});console.log("✅ DB restored:",out.restored,"safety:",out.safetyBackup);}
if(process.env.ROLLBACK_COMMAND){const r=spawnSync(process.env.ROLLBACK_COMMAND,{stdio:"inherit",shell:true});if(r.status!==0)process.exit(r.status||1);console.log("✅ App rollback command hoàn tất.");}
else console.log("⚠️  Chưa có ROLLBACK_COMMAND nên chỉ rollback database.");
