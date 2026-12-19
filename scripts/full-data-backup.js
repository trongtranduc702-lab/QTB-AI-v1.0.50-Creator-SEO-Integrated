'use strict';
const path=require('path'),service=require('../server/services/full-data-backup');
const args=process.argv.slice(2),command=args.shift();function arg(name){const i=args.indexOf('--'+name);return i>=0?args[i+1]:''}
(async()=>{const source=arg('source')||process.env.DATA_DIR,destination=arg('destination'),snapshot=arg('snapshot');let result;
 if(command==='create'){if(!source||!destination)throw Error('Cần --source DATA_DIR --destination THU_MUC_MOI --confirm ALL-WRITERS-STOPPED');result=await service.create(source,destination,{confirmation:arg('confirm')})}
 else if(command==='verify'){if(!snapshot)throw Error('Cần --snapshot THU_MUC_SNAPSHOT');const check=await service.verify(snapshot);result={ok:check.ok,files:check.files,bytes:check.bytes}}
 else if(command==='rehearse'){if(!snapshot||!destination)throw Error('Cần --snapshot SNAPSHOT --destination THU_MUC_TRONG --confirm RESTORE-INTO-EMPTY');result=await service.restoreIntoEmpty(snapshot,destination,{confirmation:arg('confirm')})}
 else if(command==='release-lock'){if(!source)throw Error('Cần --source DATA_DIR --confirm ALL-WRITERS-STOPPED');result=require('../server/services/single-writer-lock').releaseStopped(path.resolve(source),arg('confirm'))}
 else throw Error('Lệnh: create, verify, rehearse, release-lock. Xem hướng dẫn 1.0.24.');if(command==='rehearse'&&source){try{const fs=require('fs'),reportFile=path.join(source,'full-backup-report.json'),report=JSON.parse(fs.readFileSync(reportFile));if(fs.realpathSync(source)===fs.realpathSync(result.sourceRoot)&&report.createdAt===result.snapshotCreatedAt){fs.writeFileSync(reportFile+'.tmp',JSON.stringify({...report,rehearsedAt:result.rehearsedAt}));fs.renameSync(reportFile+'.tmp',reportFile);result.reportUpdated=true}}catch(_){result.reportUpdated=false}}process.stdout.write(JSON.stringify(result,null,2)+'\n')
})().catch(e=>{process.stderr.write(e.message+'\n');process.exitCode=1});
