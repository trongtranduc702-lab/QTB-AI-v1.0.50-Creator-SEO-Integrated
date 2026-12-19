'use strict';
const crypto=require('crypto');
function cleanTexts(texts){
  if(!Array.isArray(texts)||!texts.length||texts.length>10)throw Error('Chọn từ 1 đến 10 cảnh.');
  const out=texts.map((t,i)=>{const text=String(t||'').trim();if(!text)throw Error(`Cảnh ${i+1} chưa có chữ để đọc. Hãy nhận chữ từ ảnh hoặc sửa lời đọc của cảnh.`);if(text.length>4000)throw Error(`Lời đọc cảnh ${i+1} tối đa 4.000 ký tự.`);return text});
  if(out.join('').length>20000)throw Error('Tổng lời đọc tối đa 20.000 ký tự.');return out;
}
const hashes=texts=>texts.map(t=>crypto.createHash('sha256').update(t).digest('hex'));
function sceneSeconds(duration){if(!Number.isFinite(duration)||duration<=0)throw Error('Không đo được thời lượng giọng đọc. Kiểm tra FFPROBE_PATH.');const seconds=Math.max(2,Math.ceil((duration+.35)*1000)/1000);if(seconds>180)throw Error('Một cảnh đọc quá 180 giây. Hãy tách thành nhiều ảnh.');return seconds}
function narrationGraph(seconds){return seconds.map((s,i)=>`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${s},asetpts=PTS-STARTPTS[a${i}]`).concat(seconds.map((_,i)=>`[a${i}]`).join('')+`concat=n=${seconds.length}:v=0:a=1[voice]`).join(';')}
function checkSession(meta,texts,now=Date.now()){
  if(!meta||!Number.isFinite(meta.created)||now-meta.created>3600000||now<meta.created)throw Error('Giọng đọc đã hết hạn. Hãy tạo giọng lại.');
  if(JSON.stringify(meta.hashes)!==JSON.stringify(hashes(cleanTexts(texts))))throw Error('Ảnh hoặc lời đọc đã đổi thứ tự/nội dung. Hãy tạo giọng lại.');
  if(!Array.isArray(meta.seconds)||meta.seconds.length!==texts.length||meta.seconds.some(s=>!Number.isFinite(s)||s<2||s>180)||meta.seconds.reduce((a,b)=>a+b,0)>600)throw Error('Thời lượng giọng đọc không hợp lệ.');
  return meta.seconds;
}
module.exports={cleanTexts,hashes,sceneSeconds,narrationGraph,checkSession};
