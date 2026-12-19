'use strict';
const fs=require('fs');
const path=require('path');
const storage=require('../storage');
const adminGoogle=require('./admin-google-access');
function bool(v){return /^(1|true|yes|on)$/i.test(String(v||''))}
function envCheck(){
 const prod=process.env.NODE_ENV==='production', issues=[], warnings=[];
 const need=(k,min=1)=>{const v=String(process.env[k]||'').trim();if(prod&&v.length<min)issues.push(`${k} chưa được cấu hình đủ an toàn.`);return v};
 need('SESSION_SECRET',24);
 if(prod&&adminGoogle.configuredEmails().length<1)issues.push('ADMIN_GOOGLE_EMAILS phải có ít nhất 1 Gmail admin.');
 if(prod&&!adminGoogle.passwordConfigured())issues.push('ADMIN_GOOGLE_PASSWORD phải có tối thiểu 12 ký tự để bật bước xác thực thứ hai cho admin.');
 if(prod){need('GOOGLE_CLIENT_ID',10);need('GOOGLE_CLIENT_SECRET',10)}
 if(adminGoogle.passwordLoginEnabled()){need('ADMIN_USERNAME',2);need('ADMIN_PASSWORD',10)}
 const role=String(process.env.QTB_NODE_ROLE||'all').toLowerCase();
 if(prod&&role==='core'){need('QTB_MEDIA_WORKER_URL',8);need('QTB_MEDIA_WORKER_TOKEN',24)}
 if(prod&&!storage.USING_PERSISTENT_DATA_DIR)issues.push('Production cần DATA_DIR/persistent volume.');
 if(prod&&!bool(process.env.QTB_ALLOW_INSECURE_WORKER_HTTP)&&/^http:\/\//i.test(String(process.env.QTB_MEDIA_WORKER_URL||'')))warnings.push('Worker URL dùng HTTP; chỉ nên dùng trong private network/tunnel.');
 if(Number(process.env.QTB_JOB_RETENTION_HOURS||48)>48)issues.push('QTB_JOB_RETENTION_HOURS không được vượt 48.');
 return{ok:issues.length===0,issues,warnings,role,persistentStorage:storage.USING_PERSISTENT_DATA_DIR};
}
async function snapshot(){
 const remote=require('./remote-media-worker'); const retention=require('./job-retention'); const billing=require('./billing-final'); const {readDB}=require('../data/db');
 const env=envCheck(), worker=remote.configuration(), retentionPlan=retention.plan(), billingAudit=billing.audit(readDB());
 let monitor=null;try{monitor=await require('./production-monitor').collect(true)}catch(e){monitor={error:String(e.message||e)}}
 const checks={env:env.ok,billing:billingAudit.ok,retentionCap:retention.retentionHours()<=48,runningProtected:retentionPlan.runningProtected>=0,workerNoFallback:worker.role!=='core'||worker.noLocalFallback};
 return{ok:Object.values(checks).every(Boolean),checkedAt:new Date().toISOString(),version:require('../../package.json').version,checks,env,worker,retention:retentionPlan,billing:billingAudit,monitor};
}
function releaseFiles(){return['server/services/resumable-upload.js','server/services/billing-final.js','server/services/job-retention.js','server/services/production-monitor.js','server/services/remote-media-worker.js','scripts/benchmark-suite.js','public/js/qtb-resumable-upload-v1043.js'].map(x=>({path:x,exists:fs.existsSync(path.join(__dirname,'../..',x))}));}
module.exports={envCheck,snapshot,releaseFiles};
