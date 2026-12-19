import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';

const root=resolve(new URL('..',import.meta.url).pathname);
const out=mkdtempSync(join(tmpdir(),'qtb-v270-'));
try {
  execFileSync('tsc',[
    join(root,'src/templates/creative/ai-video/creator-e2e-qa.ts'),
    '--outDir',out,'--module','commonjs','--target','es2022','--moduleResolution','node',
    '--esModuleInterop','--skipLibCheck','--strict','--lib','es2022,dom'
  ],{stdio:'inherit'});
  const require=createRequire(import.meta.url);
  const qa=require(join(out,'creator-e2e-qa.js'));
  const report=qa.runCreatorE2ETestPack();
  const summary=report.results.map((item)=>({id:item.scenarioId,score:item.score,finalReady:item.finalReady,warnings:item.findings.filter((f)=>f.severity==='warning').length}));
  console.log('\nQTB Creator v2.70 E2E QA');
  console.table(summary);
  console.log(`Pack score: ${report.score}/100`);
  if(report.warnings.length) console.log(`Quality warnings: ${report.warnings.length}`);
  if(report.errors.length){
    console.error('Hard failures:');
    for(const error of report.errors) console.error(`- ${error}`);
    process.exitCode=1;
  } else {
    console.log('Hard failures: 0');
  }
} finally {
  rmSync(out,{recursive:true,force:true});
}
