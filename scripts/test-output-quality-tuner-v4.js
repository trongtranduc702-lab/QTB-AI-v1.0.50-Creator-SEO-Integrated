'use strict';
const assert=require('assert');
const tuner=require('../server/services/output-quality-tuner');

const plan={templateLock:{allowedCameraMoves:['static','push_in','pull_out','pan_left','pan_right'],outputRhythm:{pace:'medium'}},scenes:[
  {sceneRole:'hook',start:0,end:6,cameraMove:'static',cameraIntensity:.5,anchorY:.72,assetId:'a1',assetMatchSource:'auto-local',assetMatchScore:70,assetMatchQuality:'strong'},
  {sceneRole:'body',start:6,end:11,cameraMove:'static',anchorY:.7,assetId:'a1',assetMatchSource:'auto-local',assetMatchScore:70,assetMatchQuality:'strong'},
  {sceneRole:'body',start:11,end:16,cameraMove:'static',anchorY:.74,assetId:'a2',assetMatchSource:'auto-local',assetMatchScore:20,assetMatchQuality:'weak'},
  {sceneRole:'ending',start:16,end:20,cameraMove:'static',anchorY:.5,assetId:'a3',assetMatchSource:'auto-local',assetMatchScore:60,assetMatchQuality:'strong'},
]};
const assets=[
  {id:'a1',width:1920,height:1080,mime:'video/mp4'},
  {id:'a2',width:1080,height:1920,mime:'video/mp4'},
  {id:'a3',width:320,height:568,mime:'image/jpeg'},
];
const suite={subtitles:{enabled:true,position:'auto',customPosition:false,marginV:70},voice:{mode:'mix',sourceVolume:1.4,volume:3}};
const result=tuner.tune({plan,assets,ratio:'9:16',creatorSuite:suite,pace:'medium'});
const s=result.plan.scenes;
assert.notEqual(s[0].cameraMove,'static','long static scene should receive gentle motion');
assert.equal(s[0].assetTransform.fit,'fit','landscape asset in vertical should become fit-safe');
assert.equal(s[1].assetId,undefined,'adjacent repeated auto B-roll should be removed');
assert.equal(s[2].assetId,undefined,'weak auto B-roll should be removed');
assert.equal(s[3].assetId,undefined,'low-resolution auto B-roll should be removed');
assert.equal(result.creatorSuite.subtitles.position,'top','auto subtitle should avoid low subject area');
assert.equal(result.creatorSuite.voice.autoDucking,true,'mix mode should enable auto ducking');
assert.ok(result.creatorSuite.voice.sourceVolume<=.8,'source volume should be clamped for mix safety');
assert.ok(result.creatorSuite.voice.volume<=1.5,'voice volume should be clamped for mix safety');
assert.ok(result.report.changeCount>=6,'tuner should report applied changes');
console.log(`Output Quality Tuner V4 PASS · ${result.report.changeCount} safe adjustments`);
