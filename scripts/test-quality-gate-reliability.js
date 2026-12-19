'use strict';

// Exercise the public runJob flow with deterministic FFmpeg failure/log fixtures.
// The real FFmpeg smoke test lives in test-quality-gate-v640.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {createRequire} = require('node:module');
const {test} = require('node:test');

const servicePath = path.resolve(__dirname, '../server/services/creator-quality-gate.js');
const source = fs.readFileSync(servicePath, 'utf8');
const localRequire = createRequire(servicePath);

function reportFor(options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qtb-quality-test-'));
  const id = '1234567890abcdef1234';
  const jobDir = path.join(root, 'creator-render-jobs', id);
  const outputDir = path.join(root, 'outputs', 'video60_job_' + id);
  const write = (file, value) => fs.writeFileSync(file, JSON.stringify(value));
  fs.mkdirSync(jobDir, {recursive:true});
  fs.mkdirSync(outputDir, {recursive:true});
  fs.writeFileSync(path.join(outputDir, 'output.mp4'), 'fixture');
  write(path.join(jobDir, 'status.json'), {id,status:'completed'});
  write(path.join(jobDir, 'spec.json'), {
    ratio:'9:16', assets:options.assets || [],
    plan:{scenes:options.scenes || [{start:0,end:6,caption:'Cảnh thử nghiệm.',cameraMove:'push_in'}]},
  });
  const probe = {
    format:{duration:options.duration ?? '6'},
    streams:[{codec_type:'video',codec_name:'h264',width:1080,height:1920,
      pix_fmt:'yuv420p',avg_frame_rate:'30/1'},
      ...(options.noAudio ? [] : [{codec_type:'audio',codec_name:'aac'}])],
  };
  function spawnSync(bin, args) {
    if (args.includes('-show_streams')) return {status:0,stdout:JSON.stringify(probe)};
    const visual = args.includes('-vf');
    const result = visual ? options.visual : options.audio;
    if (result) return result;
    return {status:0,stderr:visual ? '' : 'mean_volume: -20.0 dB\nmax_volume: -3.0 dB'};
  }
  const module = {exports:{}};
  const context = vm.createContext({module,process,console,require(name) {
    if (name === '../storage') return {DATA_ROOT:root,OUTPUTS_DIR:path.join(root,'outputs')};
    if (name === 'child_process') return {spawnSync};
    return localRequire(name);
  }});
  try {
    vm.runInContext(source, context, {filename:servicePath});
    const report = module.exports.runJob(id);
    const saved = JSON.parse(fs.readFileSync(path.join(jobDir, 'quality-report.json')));
    const status = JSON.parse(fs.readFileSync(path.join(jobDir, 'status.json')));
    assert.equal(saved.verdict, report.verdict);
    assert.equal(status.qualityGate.status, 'completed');
    assert.equal(status.qualityGate.verdict, report.verdict);
    return report;
  } finally {
    fs.rmSync(root, {recursive:true,force:true});
  }
}

test('valid output passes and persists its report', () => {
  const report = reportFor();
  assert.equal(report.verdict, 'PASS');
  assert.equal(report.score, 100);
});

test('editing-pattern quality warnings surface before publish', () => {
  const scenes = Array.from({length:5}, (_,i) => ({start:i*3,end:(i+1)*3,caption:'Cảnh dựng thử.',sceneRole:i===0?'hook':i===4?'ending':'body',cameraMove:i<4?'whip_left':'pull_out',transition:i<4?'zoom':'fade'}));
  const report = reportFor({duration:15, scenes});
  assert.equal(report.verdict, 'WARNING');
  assert.ok(report.issues.some(x => x.code === 'camera_repetition'));
  assert.ok(report.issues.some(x => x.code === 'camera_aggressive_density'));
  assert.ok(report.issues.some(x => x.code === 'transition_density'));
});

for (const part of ['visual','audio']) {
  for (const result of [{status:1,stderr:'decoder failed'},
    {status:null,error:{code:'ETIMEDOUT'}}, {status:null,error:{code:'ENOENT'}}]) {
    test(part + ' analysis cannot pass on ' + (result.error?.code || 'decoder failure'), () => {
      const report = reportFor({[part]:result});
      assert.equal(report.verdict, 'FAIL');
      assert.ok(report.issues.some(x => x.code === part + '_analysis_failed'));
      assert.equal(report.analysis[part], 'failed');
      assert.match(report.recommendation, /FFmpeg/);
    });
  }
}

test('freeze reaching EOF is counted', () => {
  const report = reportFor({visual:{status:0,stderr:'freeze_start: 1.2'}});
  assert.equal(report.metrics.freezeSeconds, 4.8);
  assert.ok(report.issues.some(x => x.code === 'freeze_long'));
});

test('closed and trailing freeze intervals are both counted', () => {
  const report = reportFor({visual:{status:0,stderr:
    'freeze_start: 0\nfreeze_duration: 2.8\nfreeze_end: 2.8\nfreeze_start: 3'}});
  assert.equal(report.metrics.freezeSeconds, 5.8);
});

test('intentional image scene does not trigger freeze warning', () => {
  const report = reportFor({assets:[{id:'image',path:'photo.jpg',mime:'image/jpeg'}],
    visual:{status:0,stderr:'freeze_start: 0'}});
  assert.ok(!report.issues.some(x => x.code === 'freeze_long'));
});

for (const index of [-1,0,99]) {
  test('missing media at index ' + index + ' is reported', () => {
    const report = reportFor({scenes:[{start:0,end:6,useMedia:true,assetIndex:index}]});
    assert.ok(report.issues.some(x => x.code === 'asset_missing' && x.sceneIndex === 0));
  });
}

test('valid uploaded media is accepted', () => {
  const report = reportFor({assets:[{path:'media.mp4',uploadIndex:0}],
    scenes:[{start:0,end:6,useMedia:true,assetIndex:0,cameraMove:'push_in'}]});
  assert.equal(report.verdict, 'PASS');
});

test('media indexes follow uploaded assets, excluding persistent assets', () => {
  const report = reportFor({assets:[{id:'persistent',path:'old.mp4'},
    {uploadIndex:1,path:'second.mp4'}, {uploadIndex:0,path:''}],
    scenes:[{start:0,end:6,useMedia:true,assetIndex:0}]});
  assert.ok(report.issues.some(x => x.code === 'asset_missing'));
});

test('persistent media without a path is reported', () => {
  const report = reportFor({assets:[{id:'asset'}],scenes:[{start:0,end:6,assetId:'asset'}]});
  assert.ok(report.issues.some(x => x.code === 'asset_missing'));
});

test('invalid timing cannot poison report metrics with NaN', () => {
  const report = reportFor({scenes:[{start:0,end:'broken'}]});
  assert.equal(report.verdict, 'FAIL');
  assert.ok(report.issues.some(x => x.code === 'scene_timing_invalid'));
  assert.ok(Number.isFinite(report.metrics.expectedDuration));
});

test('unknown output duration cannot pass', () => {
  const report = reportFor({duration:'N/A'});
  assert.equal(report.verdict, 'FAIL');
  assert.ok(report.issues.some(x => x.code === 'duration_invalid'));
});

test('missing audio stream remains a failure', () => {
  const report = reportFor({noAudio:true});
  assert.equal(report.verdict, 'FAIL');
  assert.equal(report.analysis.audio, 'missing');
});
