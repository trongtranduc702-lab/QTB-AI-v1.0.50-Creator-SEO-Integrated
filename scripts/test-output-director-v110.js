'use strict';
const assert=require('assert');
const path=require('path');
const director=require('../server/services/output-director');
const matcher=require('../public/js/qtb-smart-asset-matcher-v1036.js');


const templateIds=['creative/free-style','news/tech-dark','news/sports-arena-dark','news/business-terminal-dark','news/travel-postcard-light'];
assert.equal(director.chooseTemplate(templateIds,{text:'AI và chip mới thay đổi ngành công nghệ',style:'dark cinematic',pace:'medium',ratio:'9:16'}).id,'news/tech-dark');
assert.equal(director.chooseTemplate(templateIds,{text:'Trận bóng đá tại sân vận động và vận động viên',style:'dynamic',pace:'fast',ratio:'9:16'}).id,'news/sports-arena-dark');
assert.equal(director.chooseTemplate(templateIds,{text:'Hành trình du lịch biển và thành phố đẹp',style:'cinematic',pace:'slow',ratio:'9:16'}).id,'news/travel-postcard-light');

const sports=director.templateRhythm('news/sports-arena-dark','fast');
assert.equal(sports.transitionBias,'energetic');
assert.ok(sports.body[1]<5,'sports fast body should stay punchy');
const business=director.templateRhythm('news/business-terminal-dark','slow');
assert.equal(business.transitionBias,'clean');
assert.ok(business.body[0]>=4,'business slow should hold longer');

const scenes=[
 {sceneRole:'hook',caption:'Bất ngờ: AI thay đổi cách dựng video',cameraMove:'crash_zoom'},
 {sceneRole:'body',caption:'Đầu tiên hệ thống phân tích từng câu',cameraMove:'static'},
 {sceneRole:'body',caption:'Tuy nhiên phần hình phải khớp đúng ngữ cảnh',cameraMove:'pan_right'},
 {sceneRole:'ending',caption:'Kết quả là video tự nhiên hơn',cameraMove:'pull_out'},
];
const directed=director.directTransitions(scenes,{templateId:'creative/free-style',pace:'fast',allowedTransitions:['cut','fade','slide_left','slide_right','zoom','whip']});
assert.equal(directed[0].transition,'cut');
assert.equal(directed[1].transition,'slide_right');
assert.equal(directed[2].transition,'slide_left');
assert.equal(directed[3].transition,'fade');

const assets=[
 {id:'a1',name:'developer typing code in AI office',tags:['developer','typing','ai','office'],mime:'video/mp4',width:1080,height:1920,duration:7},
 {id:'a2',name:'generic technology server room',tags:['technology','server','cloud'],mime:'video/mp4',width:1080,height:1920,duration:7},
 {id:'a3',name:'chef cooking food restaurant',tags:['chef','cooking','food'],mime:'video/mp4',width:1080,height:1920,duration:7},
];
const ranked=matcher.rankAssets(assets,{caption:'Lập trình viên đang gõ code xây ứng dụng AI trong văn phòng',assetQuery:'developer typing code AI office',layout:'broll',seconds:4},{ratio:'9:16',topic:'technology'});
assert.equal(ranked[0].asset.id,'a1');
assert.ok(ranked[0].score>ranked[1].score,'sentence-specific asset must beat generic domain asset');
assert.ok(ranked[0].reasons.some(x=>/khớp cụm|hành động/.test(x)),'should explain phrase/action match');

const plan=matcher.matchPlan([
 {caption:'Lập trình viên gõ code AI',assetQuery:'developer typing code AI office',layout:'broll',seconds:4},
 {caption:'Máy chủ đám mây xử lý dữ liệu',assetQuery:'cloud server data center',layout:'broll',seconds:4},
],assets,{ratio:'9:16',topic:'technology'});
assert.equal(plan.scenes[0].assetId,'a1');
assert.equal(plan.scenes[1].assetId,'a2');

const repeatedAssets=[
 {id:'r1',name:'developer typing code AI office',tags:['developer','typing','ai','office'],mime:'video/mp4',width:1080,height:1920,duration:8},
 {id:'r2',name:'developer reviewing AI dashboard office',tags:['developer','ai','dashboard','office'],mime:'video/mp4',width:1080,height:1920,duration:8},
];
const diversity=matcher.matchPlan([
 {caption:'Lập trình viên làm AI trong văn phòng',assetQuery:'developer AI office',layout:'broll',seconds:4},
 {caption:'Lập trình viên xem bảng điều khiển AI trong văn phòng',assetQuery:'developer AI dashboard office',layout:'broll',seconds:4},
],repeatedAssets,{ratio:'9:16',topic:'technology'});
assert.equal(diversity.scenes[0].assetId,'r1');

assert.equal(diversity.scenes[1].assetId,'r2','adjacent scene should prefer a different relevant asset');

const sourceQuality=matcher.rankAssets([
 {id:'low',name:'developer AI office',tags:['developer','ai','office'],mime:'video/mp4',width:360,height:640,duration:8},
 {id:'hq',name:'developer AI office',tags:['developer','ai','office'],mime:'video/mp4',width:1080,height:1920,duration:8},
],{caption:'Developer AI office',assetQuery:'developer AI office',layout:'broll',seconds:4},{ratio:'9:16',topic:'technology'});
assert.equal(sourceQuality[0].asset.id,'hq','equally relevant B-roll should prefer the sharper crop-safe source');


const snapped=director.snapCutsToTranscript([
 {start:0.11,end:2.91,caption:'Câu một'},
 {start:3.08,end:6.18,caption:'Câu hai'},
],[{start:0,end:3},{start:3,end:6.2}],{pace:'medium'});
assert.equal(snapped[0].start,0);
assert.equal(snapped[0].end,3);
assert.equal(snapped[1].start,3);
assert.equal(snapped[1].end,6.2);

const cameraPlan=director.directCameraMoves([
 {sceneRole:'hook',cameraMove:'crash_zoom',cameraIntensity:1},
 {sceneRole:'body',cameraMove:'whip_left',cameraIntensity:1},
 {sceneRole:'body',cameraMove:'whip_left',cameraIntensity:1},
 {sceneRole:'body',cameraMove:'whip_left',cameraIntensity:1},
 {sceneRole:'ending',cameraMove:'crash_zoom',cameraIntensity:1},
],{templateId:'creative/free-style',pace:'fast',allowedCameraMoves:['static','push_in','pull_out','pan_left','pan_right','tracking','crash_zoom','whip_left']});
assert.notEqual(cameraPlan[1].cameraMove,'whip_left','strong motion should cool down after a strong hook');
assert.ok(new Set(cameraPlan.slice(1,4).map(x=>x.cameraMove)).size>=2,'repeated camera move should be broken');
assert.ok(['pull_out','static'].includes(cameraPlan[4].cameraMove),'ending should resolve with a calmer move');
assert.ok(cameraPlan[2].cameraIntensity<=.78,'strong move intensity is capped');

const weakPlan=director.evaluatePlanQuality([
 {sceneRole:'hook',cameraMove:'crash_zoom',transition:'zoom',assetId:'x',start:0,end:3},
 {sceneRole:'body',cameraMove:'whip_left',transition:'whip',assetId:'x',start:3,end:6},
 {sceneRole:'body',cameraMove:'whip_left',transition:'slide_left',assetId:'x',start:6,end:9},
 {sceneRole:'body',cameraMove:'whip_left',transition:'zoom',assetId:'y',start:9,end:12},
 {sceneRole:'ending',cameraMove:'pull_out',transition:'fade',assetId:'z',start:12,end:15},
],{templateId:'creative/free-style',pace:'fast'});
assert.ok(weakPlan.issues.some(x=>x.code==='camera_too_aggressive'));
assert.ok(weakPlan.issues.some(x=>x.code==='camera_repetition'));
assert.ok(weakPlan.issues.some(x=>x.code==='broll_adjacent_repeat'));
assert.ok(weakPlan.issues.some(x=>x.code==='transition_density'));

console.log('Output director v1.11 / Smart Output V3: PASS');
