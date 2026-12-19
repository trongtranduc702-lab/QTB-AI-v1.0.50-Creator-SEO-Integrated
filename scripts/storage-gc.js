#!/usr/bin/env node
require('../server/services/env-loader');
const fs=require('fs'),path=require('path'); const storage=require('../server/storage');
const configuredHours=Number(process.env.QTB_JOB_RETENTION_HOURS||48);
const hours=Math.max(1,Math.min(48,Number.isFinite(configuredHours)?configuredHours:48));
const cutoff=Date.now()-hours*3600000; let files=0,bytes=0;
function walk(dir){ if(!fs.existsSync(dir))return; for(const name of fs.readdirSync(dir)){ const p=path.join(dir,name); let s; try{s=fs.statSync(p);}catch(_){continue;} if(s.isDirectory()){walk(p); try{if(!fs.readdirSync(p).length)fs.rmdirSync(p);}catch(_){}} else if(s.mtimeMs<cutoff){files++;bytes+=s.size; if(!process.argv.includes('--dry-run'))try{fs.unlinkSync(p);}catch(_){}} } }
for(const dir of [storage.OUTPUTS_DIR,storage.DOWNLOADS_DIR,storage.PREVIEWS_DIR])walk(dir);
if(process.argv.includes('--dry-run')){console.log(`DRY RUN: retention tối đa ${hours} giờ: ${files} file, ${(bytes/1048576).toFixed(1)} MB.`)}else{try{const r=require('../server/services/job-retention').sweep(); console.log(`✅ retention tối đa ${hours} giờ: ${files} file, ${(bytes/1048576).toFixed(1)} MB; ${r.purged||0} job đã xóa.`);}catch(_){console.log(`✅ retention tối đa ${hours} giờ: ${files} file, ${(bytes/1048576).toFixed(1)} MB.`)}}
