import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {THREE} from '../../public/js/vendor/qtb-motion-3d-deps.mjs';
import {ART_HEIGHT, beats, cameraPose, characterYaw, DURATION, FIELD_OF_VIEW, FPS, GEM_RADIUS, KIM_PLANE, KIM_POSITION, POD_POSITION} from '../src/creator-25d/timing.js';
import {captionPages, planShots, sampleShot} from '../src/creator-25d/timeline.js';
import {auditCreatorFrames} from './creator-25d-frame-audit.mjs';
import {preparePerformance,samplePerformance} from '../src/creator-25d/performance.js';
import {kimLimbPose} from '../src/creator-25d/limbs.js';
const require = createRequire(import.meta.url);
const {parseDialogue,alignedCharacters} = require('../../server/services/creator-character-dialogue');

test('Kim has fixed-length limbs from standing through the pull and flight', () => {
  const distance = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const measure = ({root,joint,end})=>[distance(root,joint),distance(joint,end)];
  const standing = kimLimbPose({});
  assert(standing.rightArm.hand.y < standing.rightArm.root.y);
  assert(standing.leftArm.hand.x < standing.leftArm.root.x);
  assert(standing.rightArm.hand.x > standing.rightArm.root.x);
  assert(Math.abs(standing.leftLeg.end.y-standing.rightLeg.end.y)<1e-8);
  assert(standing.rightLeg.end.x-standing.leftLeg.end.x>45);
  for (let frame=0; frame<=180; frame++) {
    const flying = Math.min(1,frame/60);
    const kick = Math.sin(frame*0.21);
    const hand = {x:341-53*flying,y:206+75*flying,extension:0.7*(1-flying)};
    const pose = kimLimbPose({hand,flying,kick});
    for (const limb of Object.keys(standing)) {
      const lengths = measure(standing[limb]);
      assert(measure(pose[limb]).every((value,index)=>Math.abs(value-lengths[index])<1e-8),limb);
    }
    if (flying===1) {
      assert(pose.leftArm.hand.x>105 && pose.rightArm.hand.x<275);
      assert(pose.leftLeg.end.y<408 && pose.rightLeg.end.y<408);
    }
  }
});

test('the fixed arm still reaches Kim’s original gemstone contact point', () => {
  for (const target of [{x:360,y:187,extension:1},{x:361,y:197,extension:1}]) {
    const {rightArm:{hand}} = kimLimbPose({hand:target});
    assert(Math.hypot(hand.x-target.x,hand.y-target.y)<0.01);
  }
});

test('portal pacing has a continuous station shot and distinct samples at short and extended durations', () => {
  for (const durationFrames of [24,165,330,600,5400]) {
    const shots = planShots('portal',durationFrames,FPS);
    assert.deepEqual(shots.map(shot => shot.name),['station','orbit']);
    assert.equal(shots.at(-1).to,durationFrames);
    assert.equal(sampleShot(shots,shots[1].from,FPS).time,beats.space);
    let previous = -1;
    for (let frame = 0; frame < durationFrames; frame++) {
      const {time,elapsed} = sampleShot(shots,frame,FPS);
      assert(time > previous && time < DURATION);
      assert(elapsed >= 0);
      previous = time;
    }
    if (durationFrames === 5400) assert(shots[1].from < 15 * FPS);
  }
});

test('simple actions keep existing pacing without rounding to repeated frames', () => {
  for (const action of ['inspect','touch']) {
    const shots = planShots(action,900,FPS);
    assert.equal(shots.length,1);
    assert(sampleShot(shots,1,FPS).time > 0);
    assert.equal(sampleShot(shots,899,FPS).elapsed,899/FPS);
  }
});

test('contact shot keeps the head and gemstone inside both output formats', () => {
  const axis = new THREE.Vector3(0,1,0);
  const origin = new THREE.Vector3(...KIM_POSITION);
  for (const aspect of [9/16,16/9]) {
    const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW,aspect,0.1,32);
    for (let time = beats.reach; time < beats.followShot; time += 1/FPS) {
      const {eye,aim} = cameraPose(time,'portal');
      camera.position.fromArray(eye);
      camera.lookAt(...aim);
      camera.updateMatrixWorld();
      const yaw = characterYaw(eye);
      const head = [[105,12],[105,370],[490,12],[490,370]].map(([x,y])=>new THREE.Vector3(
        (x/640 - 0.5)*KIM_PLANE[0], (0.5 - y/ART_HEIGHT)*KIM_PLANE[1], 0,
      ).applyAxisAngle(axis,yaw).add(origin));
      const gem = [-1,1].map(side=>new THREE.Vector3(POD_POSITION[0]+side*GEM_RADIUS,1.48,POD_POSITION[2]));
      for (const point of [...head,...gem]) {
        point.project(camera);
        assert(Math.abs(point.x)<0.9 && Math.abs(point.y)<0.9 && Math.abs(point.z)<1);
      }
    }
  }
});

test('the station camera and its aim advance without jumps between frames', () => {
  let previous = cameraPose(0,'portal');
  for (let frame = 1; frame / FPS < beats.space; frame++) {
    const next = cameraPose(frame / FPS,'portal');
    for (const property of ['eye','aim']) {
      const delta = previous[property].map((axis,i)=>next[property][i]-axis);
      assert(Math.hypot(...delta) < 0.09, property + ' at frame ' + frame);
    }
    previous = next;
  }
});

test('a brief caption ending stays with context and preserves all words', () => {
  const text = 'Kim chạm vào viên đá và bị hố đen cuốn khỏi quỹ đạo Trái Đất.';
  const pages = captionPages(text);
  assert.equal(pages.flat().join(' '),text);
  assert(pages.every(page => page.length <= 2));
  assert(pages.at(-1).at(-1).endsWith('Trái Đất.'));
  assert(pages.at(-1).at(-1).length >= 14);
  assert.deepEqual(captionPages('  '),[]);
});

test('timed captions and mouth shapes are gated by speaker and audio time', () => {
  const {text,speakers,marked} = parseDialogue('Dẫn: Kim nhìn viên đá.\nKim: Mở ra!\nDẫn: Đèn tắt.');
  assert(marked);
  assert.equal(text,'Kim nhìn viên đá.\nMở ra!\nĐèn tắt.');
  const glyphs = Array.from(text);
  const seconds = glyphs.length*0.12;
  const alignment = {characters:glyphs.map(c=>c==='\n'?' ':c),
    character_start_times_seconds:glyphs.map((_,i)=>i*0.12),character_end_times_seconds:glyphs.map((_,i)=>(i+1)*0.12)};
  const characters = alignedCharacters(alignment,text,seconds);
  assert.equal(characters.length,glyphs.length);
  const timeline = preparePerformance(text,{speakers,characters,seconds});
  const kim = characters.find(row=>row.offset===speakers[1].from).start;
  const narratorLine = characters.find(row=>row.offset===speakers[2].from).start;
  assert.equal(samplePerformance(timeline,.15).mouth,null);
  assert.equal(samplePerformance(timeline,kim+.025).mouth.open,0);
  assert(samplePerformance(timeline,kim+.15).mouth.open>0.7);
  assert.deepEqual(samplePerformance(timeline,kim+.15).lines,['Mở ra!']);
  assert.equal(samplePerformance(timeline,kim+.15).emotion,'surprise');
  assert.equal(samplePerformance(timeline,narratorLine+.03).mouth,null);
  assert.equal(samplePerformance(timeline,narratorLine+.03).emotion,null);
  assert.equal(alignedCharacters({...alignment,characters:['!']},text,seconds),null);
  const fallback = preparePerformance(text,{speakers,characters:null,seconds});
  assert.equal(samplePerformance(fallback,.15).mouth,null);
  assert(preparePerformance(text,null)===null);
});

test('voice cues pace contact, light, the portal and orbit in order', () => {
  const shots = planShots('portal',360,FPS,{touch:3,light:4,portal:5,orbit:7});
  assert.equal(shots[1].from,210);
  assert.equal(sampleShot(shots,90,FPS).time,beats.touch);
  assert.equal(sampleShot(shots,120,FPS).time,beats.flare);
  assert.equal(sampleShot(shots,150,FPS).time,beats.portalOpen);
  assert(sampleShot(shots,150,FPS).portalCue);
  let previous = -1;
  for (let frame=0; frame<360; frame++) {
    const {time} = sampleShot(shots,frame,FPS);
    assert(time>previous);
    previous=time;
  }
  const before = sampleShot(shots,90,FPS).time-sampleShot(shots,89,FPS).time;
  const after = sampleShot(shots,91,FPS).time-sampleShot(shots,90,FPS).time;
  assert(Math.abs(before-after)<.001);
  assert(!planShots('inspect',360,FPS,{touch:3})[0].keys);
  assert(!planShots('portal',360,FPS,{touch:0.01})[0].keys);
});

test('frame audit detects a sudden change and respects declared cuts', async () => {
  const dir = await mkdtemp(join(tmpdir(),'creator-25d-motion-'));
  const video = join(dir,'jump.mkv');
  try {
    execFileSync(process.env.FFMPEG_PATH || 'ffmpeg',[
      '-v','error','-f','lavfi','-i','color=s=64x80:r=30', '-frames:v','12',
      '-vf',"format=gray,geq=lum='if(lt(N,6),40,120)'", '-c:v','ffv1',video,
    ],{timeout:15000,windowsHide:true});
    const abrupt = await auditCreatorFrames(video,12,new Set());
    assert.deepEqual(abrupt.motionSpikes,[6]);
    assert.equal(abrupt.largestJump.frame,6);
    const planned = await auditCreatorFrames(video,12,new Set([6]));
    assert.deepEqual(planned.motionSpikes,[]);
    assert.equal(planned.largestJump.difference,0);
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
});
