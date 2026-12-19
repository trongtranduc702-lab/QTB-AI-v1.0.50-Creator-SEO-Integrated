import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const root=path.resolve(new URL('..',import.meta.url).pathname);
const req=(rel)=>{const p=path.join(root,rel);if(!fs.existsSync(p))throw new Error(`Missing ${rel}`);return p;};
const pkg=JSON.parse(fs.readFileSync(req('package.json'),'utf8'));
const lock=JSON.parse(fs.readFileSync(req('package-lock.json'),'utf8'));
if(pkg.version!==lock.version)throw new Error('Version mismatch between package.json and package-lock.json');
const [major,minor]=pkg.version.split('.').map(Number);
if(major<2||(major===2&&minor<75))throw new Error('v2.75 regression check requires project version >= 2.75.0');

const pure=[
  'src/templates/creative/ai-video/media-quality.ts',
  'src/templates/creative/ai-video/subtitle-cadence.ts',
  'src/templates/creative/ai-video/audio-mastering.ts',
  'src/templates/creative/ai-video/render-cache-plan.ts',
  'src/templates/creative/ai-video/final-quality-gate.ts',
  'src/templates/creative/ai-video/media-intelligence.ts',
];
execFileSync('tsc',['--noEmit','--target','ES2022','--module','ESNext','--moduleResolution','Bundler','--skipLibCheck',...pure.map(req)],{stdio:'inherit'});

const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-v275-'));
execFileSync('tsc',['--target','ES2022','--module','CommonJS','--skipLibCheck','--outDir',tmp,
  req('src/templates/creative/ai-video/subtitle-cadence.ts'),
  req('src/templates/creative/ai-video/render-cache-plan.ts'),
  req('src/templates/creative/ai-video/audio-mastering.ts'),
  req('src/templates/creative/ai-video/media-quality.ts'),
],{stdio:'inherit'});
const load=async(name)=>import(pathToFileURL(path.join(tmp,name)).href+'?v='+Date.now());
const subtitle=await load('subtitle-cadence.js');
const cache=await load('render-cache-plan.js');
const audio=await load('audio-mastering.js');
const media=await load('media-quality.js');
const cadence=subtitle.planSubtitleCadence({text:'Video AI cần subtitle ngắn gọn dễ đọc trên điện thoại',durationSec:3,preset:'viral'});
if(cadence.chunkSize>6||cadence.chunks.length<2)throw new Error('Subtitle cadence smoke failed');
const cachePlan=cache.planRenderCacheBudget({fingerprints:[0,1,2,3].map(sceneIndex=>({sceneIndex,hash:`h${sceneIndex}`})),changedSceneIndexes:[2],transitionOverlap:true,maxParallel:2});
if(JSON.stringify(cachePlan.renderSceneIndexes)!=='[1,2,3]'||JSON.stringify(cachePlan.reuseSceneIndexes)!=='[0]')throw new Error('Render cache budget smoke failed');
const mastering=audio.planAudioMastering({plan:[{sceneIndex:0,musicEnergy:'driving',targetMusicDb:-17,voiceDuckDb:-9,prePauseMs:0,postPauseMs:90,sfx:'impact',sfxOffsetMs:0,reason:'test'}]});
if(mastering.targetIntegratedLufs!==-14||!mastering.limiterEnabled)throw new Error('Audio mastering smoke failed');
const assessment=media.assessMediaQuality({archetype:'source-media',index:0},{id:'source',kind:'image',path:'x.jpg',tags:['ai','video'],width:1080,height:1920,sourceLabel:'original source',subjectPosition:'center'});
if(assessment.scoreDelta<=0)throw new Error('Media quality source/aspect smoke failed');

const index=fs.readFileSync(req('src/templates/creative/ai-video/index.ts'),'utf8');
for(const marker of ['media-quality','subtitle-cadence','audio-mastering','render-cache-plan','final-quality-gate'])if(!index.includes(marker))throw new Error(`Missing export ${marker}`);
const workspace=fs.readFileSync(req('src/templates/creative/ai-video/CreatorEditorWorkspace.tsx'),'utf8');
if(!workspace.includes("id:'quality'")||!workspace.includes('FinalQualityGatePanel'))throw new Error('Final Quality Gate is not wired into Creator workspace');

console.log('QTB Creator v2.75 quality pack: OK');
console.log({version:pkg.version,subtitleChunks:cadence.chunks.length,cacheRender:cachePlan.renderSceneIndexes,cacheReuse:cachePlan.reuseSceneIndexes,lufs:mastering.targetIntegratedLufs,mediaDelta:assessment.scoreDelta});
