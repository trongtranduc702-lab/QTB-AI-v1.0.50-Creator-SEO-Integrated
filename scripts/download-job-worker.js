#!/usr/bin/env node
'use strict';
const runner=require('../server/services/download-job-runner');
const jobId=String(process.argv[2]||'').trim();
if(!jobId){console.error('Missing download job id');process.exit(2)}
runner.run(jobId).then(row=>process.exit(row&&row.status==='done'?0:row&&row.status==='cancelled'?3:1)).catch(err=>{try{runner.updateRecord(jobId,{status:'failed',error:String(err&&err.message||err).slice(0,1200),completedAt:new Date().toISOString(),workerPid:null})}catch(_){};console.error(err);process.exit(1)});
