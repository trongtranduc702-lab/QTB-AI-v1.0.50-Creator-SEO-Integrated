'use strict';
const q = require('../server/services/creator-quality-gate');
const jobId = process.argv[2];
try {
  const report = q.runJob(jobId,{automatic:true});
  console.log(`[QTB Quality Gate] ${report.verdict} · ${report.score}/100 · ${report.issues.length} issue(s)`);
  process.exit(report.verdict === 'FAIL' ? 3 : 0);
} catch (e) {
  console.error(`[QTB Quality Gate] ${e && e.stack ? e.stack : e}`);
  process.exit(2);
}
