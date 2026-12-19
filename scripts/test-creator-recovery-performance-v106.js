'use strict';

const fs=require('fs');
const path=require('path');
const os=require('os');
const {spawnSync}=require('child_process');
const assert=require('assert');

const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const must=(text,token,label)=>assert(text.includes(token),`${label}: thiếu ${token}`);

async function sleep(ms){return new Promise(r=>setTimeout(r,ms));}

(async()=>{
  const html=read('public/creator-legacy.html');
  const integrated=read('public/js/qtb-creator-integrated.js')+read('public/js/qtb-creator-persistence.js');
  const route=read('server/routes/video60.js');
  const transfer=read('server/routes/storage-transfer.js');
  const pkg=JSON.parse(read('package.json'));

  for(const [token,label] of [
    ["/api/storage-transfer/proxy",'Creator proxy request'],
    ['sourceProxyUrl','Creator proxy state'],
    ['restoreRenderAfterReload','Render recovery'],
    ['render-job/by-request','Render request lookup'],
    ['qtb.creator.render.v106','Render recovery storage'],
  ]) must(html,token,label);
  for(const [token,label] of [
    ['EMERGENCY_KEY','Emergency autosave'],
    ['pagehide','Pagehide recovery'],
    ['conflict','Multi-tab save conflict'],
    ['baseRevision','Optimistic revision'],
    ['Đã khôi phục thay đổi trước khi tab đóng','Recovery UX'],
  ]) must(integrated,token,label);
  must(route,"code:'REVISION_CONFLICT'",'Server revision guard');
  must(route,"/render-job/by-request/:clientRequestId",'Server render request recovery');
  must(transfer,"router.post('/proxy'",'Proxy route');
  assert(pkg.scripts['test:creator-recovery-performance'],'Thiếu npm script recovery/performance');

  const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',ffprobe=process.env.FFPROBE_PATH||'ffprobe';
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-proxy-test-'));
  const source=path.join(temp,'source.mp4');
  const gen=spawnSync(ffmpeg,['-y','-f','lavfi','-i','testsrc2=size=1920x1080:rate=30','-f','lavfi','-i','sine=frequency=660:sample_rate=48000','-t','1.8','-c:v','libx264','-preset','ultrafast','-c:a','aac','-shortest',source],{encoding:'utf8',timeout:30000});
  assert.strictEqual(gen.status,0,`Không tạo được fixture FFmpeg: ${gen.stderr||''}`);
  const service=require(path.join(root,'server/services/creator-preview-proxy'));
  const owner='test_creator_proxy_v106';
  const ref='shared:up_test_proxy_v106';
  const started=service.start(owner,{ref,path:source,meta:{mime:'video/mp4',name:'source.mp4'}});
  assert(['processing','ready'].includes(started.status),'Proxy không vào processing/ready');
  let state=null;
  for(let i=0;i<80;i++){state=service.read(owner,started.id);if(state?.status==='ready'||state?.status==='failed')break;await sleep(150)}
  assert(state, 'Không đọc được proxy status');
  assert.strictEqual(state.status,'ready',`Proxy fail: ${state.error||'unknown'}`);
  const out=path.join(root,'public','previews',started.id,'preview.mp4');
  assert(fs.existsSync(out),'Proxy output không tồn tại');
  const probe=spawnSync(ffprobe,['-v','error','-select_streams','v:0','-show_entries','stream=codec_name,width,height','-of','json',out],{encoding:'utf8',timeout:10000});
  assert.strictEqual(probe.status,0,'ffprobe proxy fail');
  const meta=JSON.parse(probe.stdout).streams?.[0]||{};
  assert.strictEqual(meta.codec_name,'h264','Proxy phải là H.264');
  assert(Number(meta.width)<=960,`Proxy width quá lớn: ${meta.width}`);
  fs.rmSync(path.join(root,'public','previews',started.id),{recursive:true,force:true});
  fs.rmSync(temp,{recursive:true,force:true});
  console.log('✅ Creator Recovery + Proxy Performance v1.0.6 PASS');
})().catch(e=>{console.error('❌',e.stack||e.message);process.exit(1)});
