#!/usr/bin/env node
'use strict';
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const pkg=require('../package.json');
const scriptsDir=path.join(root,'scripts');
const docsDir=path.join(root,'docs');
const legacyPlatform=fs.readdirSync(scriptsDir).filter(n=>/^(check|test)-platform-v\d+\.js$/.test(n));
const oldValidation=fs.readdirSync(root).filter(n=>/^BUILD-VALIDATION-/.test(n)&&n!==`BUILD-VALIDATION-${pkg.version}.txt`);
const docs=fs.existsSync(docsDir)?fs.readdirSync(docsDir):[];
const allowedDocs=new Set(['KIEM-TRA-TRUOC-DEPLOY.md','QUBI-EASY-GUIDE-1.0.4.md','TEMPLATE-STUDIO-UPGRADE.md','AM-THANH-PHU-DE-DONG-BO.md','SUA-LOI-DE-HON.md','DEPLOY_PRODUCTION.md','DATABASE_GUIDE.md','FRAME.md','REPO-INTEGRATION.md','THREADS-v1.0.14.md','CREATOR-CLAUDE-AGENT.md','CREATOR-SKILL-COLLECTIONS.md']);
const extraDocs=docs.filter(n=>!allowedDocs.has(n));
const deps=Object.keys(pkg.dependencies||{});
const expectedDeps=['express','express-session','multer','passport','passport-google-oauth20'];
const checks=[
 ['package version current',/^1\.0\.\d+$/.test(pkg.version)],
 ['legacy platform checkers pruned',legacyPlatform.length===0],
 ['old build validations removed',oldValidation.length===0],
 ['docs reduced to current set',extraDocs.length===0&&docs.length<=allowedDocs.size],
 ['template-engine cache removed',!fs.existsSync(path.join(root,'template-engine/.template-sync-state.json'))],
 ['stale production report removed',!fs.existsSync(path.join(root,'production-check-report.json'))],
 ['production dependencies kept',expectedDeps.every(d=>deps.includes(d))&&deps.length===expectedDeps.length],
 ['current patch tests kept',['test-creator-predeploy.js','test-caption-audio-sync.js','test-caption-sync-worker.js','test-template-studio-upgrade.js','test-qubi-guide.js'].every(n=>fs.existsSync(path.join(scriptsDir,n)))],
 ['runtime tree kept',['server/index.js','public/video60.html','public/vietsub.html','template-engine/package.json'].every(n=>fs.existsSync(path.join(root,n)))]
];
let fail=0;for(const [n,ok] of checks){console.log(`${ok?'✅':'❌'} ${n}`);if(!ok)fail++;}
if(legacyPlatform.length) console.log('legacy:',legacyPlatform.join(', '));
if(extraDocs.length) console.log('extra docs:',extraDocs.join(', '));
if(fail)process.exit(1);
console.log(`\nCode cleanup current: ${checks.length}/${checks.length} PASS`);
