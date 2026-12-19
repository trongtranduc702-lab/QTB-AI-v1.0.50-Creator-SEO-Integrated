'use strict';
const fs=require('fs');const path=require('path');const assert=require('assert');
const ROOT=path.resolve(__dirname,'..');const read=p=>fs.readFileSync(path.join(ROOT,p),'utf8');
const uploader=read('public/js/qtb-resumable-upload-v1044.js');
const page=read('public/creator-legacy.html');
const route=read('server/routes/video60.js');
const editor=read('public/js/qtb-creator-editor-v1000.js');
const worker=read('server/workers/video60-render-job.js');
assert(/adaptiveConcurrency/.test(uploader)&&/Promise\.all\(Array\.from/.test(uploader),'resumable upload must use parallel workers');
assert(/localStorage\.setItem\(storageKey\(file\),session\.id\)/.test(uploader),'completed source session must remain reusable');
assert(/ensureSourceUploaded/.test(page)&&/fd\.append\('sourceRef',sourceRef\)/.test(page),'Creator must upload source once and send sourceRef to plan');
assert(/resumableUpload\.resolve\(ownerId, req\.body\.sourceRef\)/.test(route),'video60 plan must resolve owner-scoped sourceRef');
assert(/sourceTransform/.test(editor)&&/mediaTransform\(s/.test(editor),'Editor must support sourceTransform');
assert(!/Video nguồn chỉ preview; crop kéo áp dụng cho B-roll/.test(editor),'source crop must no longer be disabled');
assert(/sourceFraming\.build\(scene,w,h\)/.test(read('server/services/creator-scene-renderer.js')),'render worker must apply shared source framing');
assert(/sourceFraming\.build\(scene,w,h\)/.test(read('server/services/creator-scene-renderer.js')),'legacy renderer must apply shared source framing');
console.log('Creator upload + source crop v1.0.5: PASS');
const {spawnSync}=require('child_process');
const framing=require('../server/services/source-framing');
for(const scene of [
  {sourceTransform:{fit:'fill',zoom:1.25,anchorX:.2,anchorY:.7}},
  {sourceTransform:{fit:'fit',zoom:1.05,anchorX:.8,anchorY:.25}},
]){
  const built=framing.build(scene,360,640);assert(/scale=/.test(built.filter)&&/(crop|pad)=/.test(built.filter),'source framing filter must be generated');
  const ff=spawnSync(String(process.env.FFMPEG_PATH||'ffmpeg'),['-v','error','-f','lavfi','-i','testsrc2=size=640x360:rate=30','-t','0.25','-vf',built.filter,'-f','null','-'],{encoding:'utf8',timeout:30000});
  assert.strictEqual(ff.status,0,`FFmpeg source framing failed: ${String(ff.stderr||'').slice(-500)}`);
}
console.log('Creator source framing FFmpeg: PASS');
