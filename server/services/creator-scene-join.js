'use strict';
const fs=require('fs'),path=require('path'),profile=require('./creator-render-profile');
function transitionFor(scene={},style={}){
 const value=scene.transition;
 if(value==='cut')return 'cut';
 if(['fade','slide_left','slide_right','zoom','whip'].includes(value))return value;
 return /(soft|fade|cinematic|dissolve)/i.test(style.transitionStyle||'')?'fade':'cut';
}
// Transitions occupy the END of the outgoing scene. The outgoing footage keeps
// moving; the incoming first frame is revealed without rewinding or shortening.
function prepare({files,scenes,style={},dir,ff,preview=false}){
 const prepared=[files[0]];
 for(let i=1;i<files.length;i++){
  const mode=transitionFor(scenes[i],style);if(mode==='cut'){prepared.push(files[i]);continue}
  const previous=Math.max(.8,Number(scenes[i-1].end)-Number(scenes[i-1].start)),current=Math.max(.8,Number(scenes[i].end)-Number(scenes[i].start));
  const totalFrames=Math.max(24,Math.round(previous*30)),frames=Math.max(3,Math.min(9,Math.round(Math.min(previous,current)*30/4))),start=totalFrames-frames,span=(frames-1)/30,p=`min(1,T/${span.toFixed(6)})`,ease=`(${p}*${p}*(3-2*${p}))`,out=path.join(dir,`transition-${i}.mp4`);
  const front=`[0:v]setpts=PTS-STARTPTS,fps=30,tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${totalFrames},split=2[body][oldtail];[body]trim=end_frame=${start},setpts=PTS-STARTPTS[head];[oldtail]trim=start_frame=${start}:end_frame=${totalFrames},setpts=PTS-STARTPTS,format=yuv420p[old];[1:v]fps=30,trim=end_frame=1,loop=loop=${frames-1}:size=1:start=0,setpts=N/(30*TB),trim=end_frame=${frames},format=yuv420p[new];`;
  let mix;
  if(mode==='slide_left'||mode==='slide_right'||mode==='whip'){
   const tp=p.replace(/T/g,'t'),te=`(${tp}*${tp}*(3-2*${tp}))`,sign=mode==='slide_right'?'-':'';
   mix=`[old][new]overlay=x='${sign}W*(1-${te})':y=0:eval=frame:shortest=1[mix];`;
  }else mix=`[old][new]blend=all_expr='A*(1-${ease})+B*${ease}'[mix];`;
  const graph=front+mix+`[head][mix]concat=n=2:v=1:a=0,fps=30,tpad=stop_mode=clone:stop_duration=1,format=yuv420p[v]`;
  ff(['-y','-i',prepared[i-1],'-i',files[i],'-filter_complex_threads','1','-filter_complex',graph,'-map','[v]','-map','0:a?','-t',previous.toFixed(6),...profile.x264Args({preview}),...profile.audioArgs({preview}),'-movflags','+faststart',out],600000);prepared[i-1]=out;prepared.push(files[i]);
 }
 return prepared;
}
function join({files,scenes,style={},outPath,ff,preview=false}){
 const dir=path.dirname(outPath),prepared=prepare({files,scenes,style,dir,ff,preview});
 const list=path.join(dir,'concat.txt');fs.writeFileSync(list,prepared.map((p,i)=>`file '${path.resolve(p).replace(/\\/g,'/').replace(/'/g,"'\\''")}'\nduration ${(Math.round(Math.max(.8,Number(scenes[i].end)-Number(scenes[i].start))*30)/30).toFixed(6)}`).join('\n')+'\n');
 const duration=scenes.reduce((n,s)=>n+Math.max(.8,Number(s.end)-Number(s.start)),0);
 // Regenerate one continuous CFR clock. AAC packet padding must not accumulate
 // as a visible pause each time a separately encoded scene is appended.
 ff(['-y','-f','concat','-safe','0','-i',list,'-vf','fps=30,tpad=stop_mode=clone:stop_duration=1,setpts=N/(30*TB)','-af','aresample=async=1:first_pts=0,apad','-t',duration.toFixed(6),...profile.x264Args({preview}),...profile.audioArgs({preview}),'-movflags','+faststart',outPath],900000);
 return {duration,transitions:prepared.filter((p,i)=>p!==files[i]).length};
}
module.exports={join,prepare,transitionFor};
