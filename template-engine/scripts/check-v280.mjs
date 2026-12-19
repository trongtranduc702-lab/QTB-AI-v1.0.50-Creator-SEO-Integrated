import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const root=path.resolve(new URL('..', import.meta.url).pathname);
const ai=path.join(root,'src/templates/creative/ai-video');
const required=['project-recovery.ts','render-job-orchestrator.ts','media-fallback.ts','production-readiness.ts','ProductionReadinessPanel.tsx'];
for (const file of required) {
  if (!fs.existsSync(path.join(ai,file))) throw new Error(`Missing ${file}`);
}
const workspace=fs.readFileSync(path.join(ai,'CreatorEditorWorkspace.tsx'),'utf8');
if(!workspace.includes("id:'readiness'")||!workspace.includes('ProductionReadinessPanel')) throw new Error('Production Readiness is not wired into Creator workspace');
const index=fs.readFileSync(path.join(ai,'index.ts'),'utf8');
for(const marker of ['project-recovery','render-job-orchestrator','media-fallback','production-readiness']) if(!index.includes(marker)) throw new Error(`Missing export ${marker}`);
execFileSync('tsc',[
  '--target','ES2020','--module','ES2020','--moduleResolution','node','--esModuleInterop','true','--skipLibCheck','true','--outDir',path.join(root,'.tmp-v280'),
  path.join(ai,'project-recovery.ts'),path.join(ai,'render-job-orchestrator.ts'),path.join(ai,'media-fallback.ts'),path.join(ai,'production-readiness.ts'),
],{stdio:'inherit'});
const {createAutosaveEnvelope,verifyAutosaveEnvelope,inspectRecovery}=await import(path.join(root,'.tmp-v280/project-recovery.js'));
const {createRenderJobQueue,enqueueRenderJob,claimRunnableJobs,completeRenderJob}=await import(path.join(root,'.tmp-v280/render-job-orchestrator.js'));
const {chooseMediaFallback}=await import(path.join(root,'.tmp-v280/media-fallback.js'));
const env=createAutosaveEnvelope({projectId:'demo',snapshot:{scene:1},version:2,savedAt:100});
if (!verifyAutosaveEnvelope(env)) throw new Error('Autosave checksum test failed');
const recovery=inspectRecovery({envelope:env,currentVersion:1,now:200});
if (!recovery.canRestore) throw new Error('Recovery inspection failed');
let queue=createRenderJobQueue(1);
queue=enqueueRenderJob(queue,{id:'final-1',kind:'final',sceneIndexes:[0,1],maxAttempts:2,createdAt:1});
queue=claimRunnableJobs(queue,2);
if (queue.jobs[0]?.status!=='running') throw new Error('Render claim failed');
queue=completeRenderJob(queue,'final-1',3);
if (queue.jobs[0]?.status!=='completed') throw new Error('Render complete failed');
const fallback=chooseMediaFallback({sceneIndex:0,archetype:'hook',hasPrimaryMedia:false});
if (fallback.kind!=='kinetic-typography') throw new Error('Media fallback failed');
fs.rmSync(path.join(root,'.tmp-v280'),{recursive:true,force:true});
console.log('v2.80 production readiness checks: OK');
