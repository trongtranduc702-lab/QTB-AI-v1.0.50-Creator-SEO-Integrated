(function(root,f){if(typeof module==='object'&&module.exports)module.exports=f();else root.QTBCameraMotion=f()})(typeof window==='undefined'?globalThis:window,()=>{
'use strict';
const n=(v,a,b,d)=>Number.isFinite(Number(v))?Math.max(a,Math.min(b,Number(v))):d;
function normalize(m={}){return {zoomStart:n(m.zoomStart,1,1.6,1),zoomEnd:n(m.zoomEnd,1,1.6,1),xStart:n(m.xStart,0,1,.5),xEnd:n(m.xEnd,0,1,.5),yStart:n(m.yStart,0,1,.5),yEnd:n(m.yEnd,0,1,.5),moveStart:n(m.moveStart,0,1,0),moveEnd:n(m.moveEnd,0,1,1),fade:n(m.fade,0,.8,0)}}
function normalizePath(points){
 if(!Array.isArray(points)||points.length<2||points.length>8)throw Error('Camera cần từ 2 đến 8 điểm.');
 const result=points.map(p=>({time:Number(p.time),x:Number(p.x),y:Number(p.y),zoom:Number(p.zoom)}));
 for(let i=0;i<result.length;i++){const p=result[i];if(!Object.values(p).every(Number.isFinite)||p.time<0||p.time>1||p.x<0||p.x>1||p.y<0||p.y>1||p.zoom<1||p.zoom>1.6||(i&&p.time<=result[i-1].time))throw Error('Mốc phải tăng dần; thời gian/X/Y từ 0–1, zoom từ 1–1.6.');}
 if(result[0].time!==0||result[result.length-1].time!==1)throw Error('Điểm đầu phải ở 0, điểm cuối phải ở 1.');
 return result;
}
function forScene(s={},asset=false){
 if(s.cameraPath)return {points:normalizePath(s.cameraPath)};
 if(s.customMotion)return normalize(s.customMotion);
 const t=asset?s.assetTransform||{}:s.sourceTransform||{},intensity=n(s.cameraIntensity,.2,1,.65),delta=.035+intensity*.065;
 const key=asset&&t.motion&&t.motion!=='static'?t.motion:(s.cameraMove||({zoom_in:'push_in',zoom_out:'pull_out',pan:'pan_right',punch:'crash_zoom'}[s.effect])||'static');
 const m=normalize({xStart:t.anchorX??s.anchorX??.5,xEnd:t.anchorX??s.anchorX??.5,yStart:t.anchorY??s.anchorY??.5,yEnd:t.anchorY??s.anchorY??.5});
 if(key==='whip_left'||key==='whip_right'){const start=key==='whip_left'?1:0;return {points:normalizePath([{time:0,x:start,y:.5,zoom:1+delta},{time:.25,x:.5,y:.5,zoom:1+delta},{time:1,x:.5,y:.5,zoom:1+delta}])}}
 if(key==='crash_zoom'){return {points:normalizePath([{time:0,x:m.xStart,y:m.yStart,zoom:1},{time:.3,x:m.xStart,y:m.yStart,zoom:1+delta*1.35},{time:1,x:m.xStart,y:m.yStart,zoom:1+delta*1.35}])}}
 if(key==='tracking'||key==='parallax'||key==='handheld'){
  const zoom=1+delta,offset=key==='handheld'?.08:.3,mid=key==='parallax'?.5:.54;
  return {points:normalizePath([{time:0,x:.5-offset,y:.5,zoom},{time:.35,x:.5,y:key==='handheld'?.54:.5,zoom:zoom+delta*.2},{time:.7,x:.5+offset,y:key==='handheld'?.46:mid,zoom:zoom+delta*.35},{time:1,x:.5,y:.5,zoom:zoom+delta*.5}])};
 }
 if(['push_in','zoom_in','crash_zoom'].includes(key))m.zoomEnd=1+delta*(key==='crash_zoom'?1.35:1);
 else if(['pull_out','zoom_out'].includes(key))m.zoomStart=1+delta;
 else if(['pan_left','pan_right','whip_left','whip_right'].includes(key)){m.zoomStart=m.zoomEnd=1+delta;m.xStart=key.includes('left')?1:0;m.xEnd=1-m.xStart}
 else if(['tilt_up','tilt_down'].includes(key)){m.zoomStart=m.zoomEnd=1+delta;m.yStart=key==='tilt_up'?1:0;m.yEnd=1-m.yStart}
 else return null;
 return m;
}
function slopes(rows,key){const d=rows.slice(0,-1).map((a,i)=>(rows[i+1][key]-a[key])/(rows[i+1].time-a.time));return rows.map((_,i)=>{if(i===0||i===rows.length-1||d[i-1]*d[i]<=0)return 0;const a=rows[i].time-rows[i-1].time,b=rows[i+1].time-rows[i].time,w1=2*b+a,w2=b+2*a;return (w1+w2)/(w1/d[i-1]+w2/d[i])})}
function coefficients(rows,key,i){const a=rows[i],b=rows[i+1],dt=b.time-a.time,m=slopes(rows,key),v0=a[key],v1=b[key],s0=m[i]*dt,s1=m[i+1]*dt;return [2*v0-2*v1+s0+s1,-3*v0+3*v1-2*s0-s1,s0,v0]}
function sample(m,p){if(m?.points){const rows=normalizePath(m.points),t=n(p,0,1,0);let i=0;while(i<rows.length-2&&t>rows[i+1].time)i++;const u=n((t-rows[i].time)/(rows[i+1].time-rows[i].time),0,1,0);function value(key){const [a,b,c,d]=coefficients(rows,key,i);return ((a*u+b)*u+c)*u+d}return {zoom:value('zoom'),x:value('x'),y:value('y')}}m=normalize(m);p=n((p-m.moveStart)/Math.max(.001,m.moveEnd-m.moveStart),0,1,0);const e=p*p*(3-2*p),mix=(a,b)=>a+(b-a)*e;return {zoom:mix(m.zoomStart,m.zoomEnd),x:mix(m.xStart,m.xEnd),y:mix(m.yStart,m.yEnd)}}
function pathFilter(points,w,h,d){const rows=normalizePath(points),frames=Math.max(1,Math.round(d*30)-1);function expr(key){let out=rows.at(-1)[key].toFixed(7);for(let i=rows.length-2;i>=0;i--){const left=rows[i],right=rows[i+1],t=`min(1,max(0,(on-${(left.time*frames).toFixed(6)})/${Math.max(.001,(right.time-left.time)*frames).toFixed(6)}))`,c=coefficients(rows,key,i).map(x=>x.toFixed(7)),v=`(((${c[0]})*${t}+(${c[1]}))*${t}+(${c[2]}))*${t}+(${c[3]})`;out=`if(lt(on,${(right.time*frames).toFixed(6)}),${v},${out})`}return out}return `fps=30,scale=${w*2}:${h*2}:flags=bicubic,format=yuv444p,zoompan=z='${expr('zoom')}':x='(iw-iw/zoom)*(${expr('x')})':y='(ih-ih/zoom)*(${expr('y')})':d=1:s=${w}x${h}:fps=30,setsar=1`}
function filter(m,w,h,d){if(m?.points)return pathFilter(m.points,w,h,d);m=normalize(m);const frames=Math.max(1,Math.round(d*30)-1),start=m.moveStart*frames,span=Math.max(1,(m.moveEnd-m.moveStart)*frames),p=`min(1,max(0,(on-${start.toFixed(4)})/${span.toFixed(4)}))`,e=`(${p}*${p}*(3-2*${p}))`,mix=(a,b)=>`${a.toFixed(6)}+(${(b-a).toFixed(6)})*${e}`;
 // Supersampling and 4:4:4 chroma reduce integer crop stepping in slow pans.
 // Normalize cadence BEFORE zoompan: d=1 otherwise retimes 24/60 fps inputs.
 let f=`fps=30,scale=${w*2}:${h*2}:flags=bicubic,format=yuv444p,zoompan=z='${mix(m.zoomStart,m.zoomEnd)}':x='(iw-iw/zoom)*(${mix(m.xStart,m.xEnd)})':y='(ih-ih/zoom)*(${mix(m.yStart,m.yEnd)})':d=1:s=${w}x${h}:fps=30,setsar=1`;
 const fade=Math.min(m.fade,d/2);if(fade>0)f+=`,fade=t=in:st=0:d=${fade.toFixed(3)},fade=t=out:st=${Math.max(0,d-fade).toFixed(3)}:d=${fade.toFixed(3)}`;return f;
}
return {normalize,normalizePath,forScene,sample,filter};
});
