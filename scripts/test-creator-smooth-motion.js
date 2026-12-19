'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path'),{spawnSync}=require('child_process');
const camera=require('../public/js/qtb-camera-motion'),renderer=require('../server/services/creator-scene-renderer'),joiner=require('../server/services/creator-scene-join');
const ffmpeg=process.env.FFMPEG_PATH||'ffmpeg',ffprobe=process.env.FFPROBE_PATH||'ffprobe';
function ff(args){const r=spawnSync(ffmpeg,['-v','error','-threads','1',...args],{encoding:'utf8',timeout:180000});assert.equal(r.status,0,r.stderr)}
function probe(file){const p=spawnSync(ffprobe,['-v','error','-select_streams','v:0','-count_frames','-show_entries','stream=nb_read_frames,r_frame_rate,duration:frame=best_effort_timestamp_time','-of','json',file],{encoding:'utf8',maxBuffer:8*1024*1024});assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout)}
test('camera easing starts/stops softly, honors anchors and custom hold intervals',()=>{
 const m=camera.forScene({cameraMove:'tilt_up',sourceTransform:{anchorX:.2}});assert.equal(m.xStart,.2);assert.ok(camera.sample(m,0).y>camera.sample(m,1).y);
 const push=camera.forScene({cameraMove:'push_in'}),first=camera.sample(push,1/59).zoom-1,middle=camera.sample(push,.5).zoom-camera.sample(push,.5-1/59).zoom;assert.ok(first<middle/8);
 const hold={zoomStart:1,zoomEnd:1.15,moveStart:.2,moveEnd:.8};assert.equal(camera.sample(hold,.1).zoom,1);assert.equal(camera.sample(hold,.9).zoom,1.15);
});
test('24/25/60 fps footage and still B-roll keep 2s / 60 frames under camera motion; joins preserve clocks without black flashes',{timeout:180000},()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'qtb-motion-'));try{
 const scenes=[],files=[];
 for(const rate of [24,25,60]){
  const source=path.join(temp,`source-${rate}.mp4`),out=path.join(temp,`scene-${rate}.mp4`);ff(['-y','-f','lavfi','-i',`testsrc2=s=320x180:r=${rate}:d=2`,'-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',source]);
  const scene={start:0,end:2,cameraMove:rate===24?'push_in':rate===25?'pull_out':'pan_left',transition:rate===25?'fade':'slide_left'};
  renderer.makeScene({sourcePath:source,scene,outPath:out,size:[320,180],style:{},ff,hasAudioTrack:()=>true});
  const meta=probe(out);assert.equal(meta.streams[0].nb_read_frames,'60',`input ${rate} fps`);assert.equal(meta.streams[0].r_frame_rate,'30/1');assert.ok(Math.abs(Number(meta.streams[0].duration)-2)<.04);scenes.push(scene);files.push(out);
 }
 const png=path.join(temp,'still.png'),imageOut=path.join(temp,'still.mp4');ff(['-y','-f','lavfi','-i','testsrc2=s=320x180','-frames:v','1',png]);renderer.makeScene({sourcePath:path.join(temp,'source-24.mp4'),asset:{path:png,mime:'image/png'},scene:{start:0,end:2,assetTransform:{motion:'zoom_out'}},outPath:imageOut,size:[320,180],style:{},ff,hasAudioTrack:()=>true});assert.equal(probe(imageOut).streams[0].nb_read_frames,'60');
 const result=path.join(temp,'output.mp4');joiner.join({files,scenes,style:{},outPath:result,ff});const meta=probe(result);assert.equal(meta.streams[0].nb_read_frames,'180');const times=meta.frames.map(f=>Number(f.best_effort_timestamp_time));for(let i=1;i<times.length;i++)assert.ok(Math.abs(times[i]-times[i-1]-1/30)<.0001);
 const frame=(file,index)=>{const r=spawnSync(ffmpeg,['-v','error','-i',file,'-vf',`select=eq(n\\,${index}),scale=80:45`,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-'],{encoding:null});assert.equal(r.status,0);return r.stdout};const tail=frame(result,59),boundary=frame(result,60);assert.equal(tail.length,boundary.length);const difference=tail.reduce((n,v,i)=>n+Math.abs(v-boundary[i]),0)/tail.length;assert.ok(difference<7,`boundary must match next first frame; mean difference ${difference}`);const firstMix=frame(result,51),realOutgoing=frame(files[0],51);const startDifference=realOutgoing.reduce((n,v,i)=>n+Math.abs(v-firstMix[i]),0)/realOutgoing.length;assert.ok(startDifference<7,`transition must start from moving outgoing frame, not a held tail; difference ${startDifference}`);
 const black=spawnSync(ffmpeg,['-hide_banner','-i',result,'-vf','blackdetect=d=0.02:pix_th=0.05','-an','-f','null','-'],{encoding:'utf8'});assert.equal(black.status,0,black.stderr);assert.doesNotMatch(black.stderr,/black_start:/);
 // Bright red to blue: the boundary must contain a real color blend, no dip to black.
 const red=path.join(temp,'red.mp4'),blue=path.join(temp,'blue.mp4');for(const [c,out]of [['red',red],['blue',blue]])ff(['-y','-f','lavfi','-i',`color=c=${c}:s=160x90:r=30:d=1`,'-c:v','libx264','-pix_fmt','yuv420p',out]);const mixed=path.join(temp,'mixed.mp4');joiner.join({files:[red,blue],scenes:[{start:0,end:1},{start:0,end:1,transition:'fade'}],outPath:mixed,ff});const raw=spawnSync(ffmpeg,['-v','error','-ss','0.866667','-i',mixed,'-frames:v','1','-vf','scale=1:1','-f','rawvideo','-pix_fmt','rgb24','-'],{encoding:null});assert.equal(raw.status,0);assert.ok(raw.stdout[0]>35&&raw.stdout[2]>35,`expected mixed red and blue, got ${[...raw.stdout]}`);
 }finally{if(process.env.QTB_MOTION_QA_COPY)fs.cpSync(temp,process.env.QTB_MOTION_QA_COPY,{recursive:true});fs.rmSync(temp,{recursive:true,force:true})}
});
