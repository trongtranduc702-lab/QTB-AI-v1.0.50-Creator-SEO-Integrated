'use strict';
function number(value,min,max,fallback){const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback}
function composition(raw,count){
  if(!count||count>10)throw Error('Chọn từ 1 đến 10 ảnh chụp Threads.');
  const durations=Array.isArray(raw.durations)?raw.durations:[];
  if(durations.length!==count)throw Error('Thời gian hiển thị chưa khớp số ảnh.');
  const seconds=durations.map(v=>number(v,2,180,6));
  const duration=seconds.reduce((a,b)=>a+b,0);
  if(duration>600)throw Error('Tổng video tối đa 600 giây.');
  const width=Math.round(number(raw.width,70,96,92)*720/100/2)*2;
  const y=Math.round(number(raw.top,5,35,12)*1280/100);
  let time=0;
  const graph=['[0:v]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,fps=30[base0]'];
  seconds.forEach((s,i)=>{
    const end=time+s;
    graph.push(`[${i+1}:v]scale=${width}:768:force_original_aspect_ratio=decrease,setsar=1,format=rgba[shot${i}]`);
    graph.push(`[base${i}][shot${i}]overlay=x=(W-w)/2:y=${y}:enable='gte(t,${time})*lt(t,${end})':eof_action=pass[base${i+1}]`);
    time=end;
  });
  return {duration,seconds,graph:graph.join(';'),output:`[base${count}]`,audio:raw.audio===true||raw.audio==='true'};
}
module.exports={composition};
