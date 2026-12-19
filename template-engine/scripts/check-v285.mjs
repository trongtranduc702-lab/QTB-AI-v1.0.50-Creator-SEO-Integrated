import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const root=path.resolve(new URL('..',import.meta.url).pathname);
const ai=path.join(root,'src/templates/creative/ai-video');
const workspace=fs.readFileSync(path.join(ai,'CreatorEditorWorkspace.tsx'),'utf8');
if(!workspace.includes("id:'runtime'")||!workspace.includes('RuntimeHealthPanel'))throw new Error('Runtime panel not wired');
const files=['provider-runtime.ts','project-storage.ts','render-worker-runtime.ts','runtime-health.ts','RuntimeHealthPanel.tsx'];
for(const f of files) if(!fs.existsSync(path.join(ai,f))) throw new Error(`Missing ${f}`);
execFileSync('tsc',['--noEmit','--target','ES2022','--module','ES2022','--moduleResolution','bundler','--skipLibCheck','true',
  path.join(ai,'provider-runtime.ts'),path.join(ai,'project-storage.ts'),path.join(ai,'render-worker-runtime.ts'),path.join(ai,'runtime-health.ts')],{stdio:'inherit'});
const out=path.join(root,'.tmp-v285');
execFileSync('tsc',['--target','ES2022','--module','ES2022','--moduleResolution','bundler','--skipLibCheck','true','--outDir',out,
  path.join(ai,'project-storage.ts'),path.join(ai,'render-worker-runtime.ts')],{stdio:'inherit'});
const {MemoryProjectStore,nextProjectRecord}=await import(path.join(out,'project-storage.js'));
const {buildRemotionRenderCommand}=await import(path.join(out,'render-worker-runtime.js'));
const store=new MemoryProjectStore();
let rec=nextProjectRecord({projectId:'demo',payload:{x:1},now:1});await store.save(rec);
rec=nextProjectRecord({projectId:'demo',payload:{x:2},current:rec,now:2});await store.save(rec);
if((await store.load('demo'))?.revision!==2)throw new Error('storage revision failed');
let stale=false;try{await store.save({projectId:'demo',revision:1,updatedAt:3,payload:{x:3}})}catch{stale=true}if(!stale)throw new Error('stale revision guard failed');
const cmd=buildRemotionRenderCommand({jobId:'j1',compositionId:'Video',outputPath:'videos/demo/output/video.mp4'});
if(!cmd.args.includes('render')||cmd.args.includes(';'))throw new Error('render command failed');
const runtimeSource=fs.readFileSync(path.join(ai,'runtime-health.ts'),'utf8');
if(!runtimeSource.includes('storageReady')||!runtimeSource.includes('workerReady'))throw new Error('runtime health incomplete');
for(const f of ['project-store.mjs','render-worker.mjs','enqueue-render.mjs','provider-smoke.mjs']) if(!fs.existsSync(path.join(root,'scripts',f))) throw new Error(`Missing runtime script ${f}`);
fs.rmSync(out,{recursive:true,force:true});
console.log('v2.85 real integration checks: OK');
