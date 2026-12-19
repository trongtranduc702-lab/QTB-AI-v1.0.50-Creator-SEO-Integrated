'use strict';
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const profile=require('../server/services/creator-render-profile');
const worker=require('../server/workers/video60-render-job');
const sceneEngine=require('../public/js/qtb-smart-scene-engine-v1034');

assert.deepEqual(profile.ratioSize('9:16',false),[1080,1920]);
assert.deepEqual(profile.ratioSize('16:9',false),[1920,1080]);
assert.deepEqual(profile.ratioSize('9:16',true),[720,1280]);
assert.ok(profile.x264Args({preview:false}).includes('18'));
assert.ok(profile.x264Args({preview:true}).includes('22'));
assert.match(profile.SOCIAL_LOUDNESS_FILTER,/I=-16/);

const filter=worker.sceneVisualFilter({effect:'zoom_in',cameraMove:'push_in',cameraIntensity:.7,anchorX:.5,anchorY:.5},720,1280,{transitionStyle:'cinematic'},1.2);
assert.match(filter,/zoompan=/);
assert.doesNotMatch(filter,/fade=t=in/); // transitions blend neighboring clips, never fade each scene to black
assert.equal(require('../server/services/creator-scene-join').transitionFor({}, {transitionStyle:'cinematic'}),'fade');

const text=Array.from({length:20},(_,i)=>`Ý ${i+1} giải thích một chi tiết quan trọng của nội dung.`).join(' ');
for(const [pace,maxScenes,maxSeconds] of [['fast',14,6],['medium',14,8.5],['slow',14,12]]){
  const plan=sceneEngine.buildPlan({text,duration:60,pace});
  assert.ok(plan.scenes.length<=maxScenes);
  assert.ok(Math.max(...plan.scenes.map(x=>Number(x.seconds)||0))<=maxSeconds+.001);
  assert.ok(Math.abs(plan.totalSeconds-60)<=.2);
}

const ff=spawnSync(process.env.FFMPEG_PATH||'ffmpeg',['-version'],{encoding:'utf8',windowsHide:true,timeout:10000});
assert.equal(ff.status,0);
console.log('Output Quality Upgrade PASS · HQ 1080p · dynamic camera · bounded scene rhythm · social loudness');
