(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBCreatorPreflight=factory()})(typeof window==='undefined'?globalThis:window,()=>{
 'use strict';
 function inspect({plan,sourceDuration=0,sourceReady=false,assets=[],suite={}}={}){
  const issues=[],scenes=plan?.scenes;const add=(level,code,message,scene=null)=>issues.push({level,code,message,scene});let duration=0;
  if(!sourceReady)add('error','source','Chưa có nguồn dựng sẵn sàng. Chọn video và lưu/tạo storyboard trước.');
  if(!Array.isArray(scenes)||!scenes.length||scenes.length>18)add('error','scenes','Storyboard cần từ 1 đến 18 cảnh.');
  for(const [i,s]of (Array.isArray(scenes)?scenes:[]).entries()){
   const start=Number(s.start),end=Number(s.end),seconds=end-start;if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||seconds<.799||seconds>120)add('error','timing',`Cảnh ${i+1}: mốc thời gian không hợp lệ.`,i);else duration+=seconds;
   if(sourceDuration>0&&end>sourceDuration+.15&&!s.useMedia&&!s.assetId)add('error','outside-source',`Cảnh ${i+1} vượt video nguồn.`,i);
   const uploadAssets=assets.filter(a=>!a.id);const selected=assets.some(a=>Number.isInteger(a.uploadIndex))?assets.find(a=>a.uploadIndex===s.assetIndex):uploadAssets[s.assetIndex];
   if(s.assetId&&!assets.some(a=>a.id===s.assetId))add('error','missing-library',`Cảnh ${i+1} thiếu tệp trong thư viện dự án.`,i);
   if(s.useMedia&&!s.assetId&&(!Number.isInteger(s.assetIndex)||!selected||selected.missing))add('error','missing-media',`Cảnh ${i+1} thiếu B-roll; có nguy cơ trống hình.`,i);
   if(String(s.caption||s.headline||'').length>140)add('warning','caption-long',`Cảnh ${i+1}: tiêu đề dài, nên rút gọn để dễ đọc.`,i);
   if(String(s.narration||'').length>Math.max(1,seconds)*18)add('warning','narration-long',`Cảnh ${i+1}: lời đọc có thể vượt thời lượng; nghe bản test trước.`,i);
  }
  if(duration>600)add('error','duration','Video vượt giới hạn kiểm tra 10 phút.');
  const script=String(suite.voice?.script||'').trim();if(['tts','mix'].includes(suite.voice?.mode)&&script.length>duration*18)add('warning','voice-long','Script giọng đọc có thể dài hơn video.');
  if(suite.subtitles?.enabled!==false&&suite.subtitles?.sync==='manual'&&!suite.subtitles?.cues?.length)add('error','empty-captions','Chưa có dòng phụ đề thủ công.');
  if(suite.subtitles?.enabled!==false&&suite.subtitles?.sync==='audio')add('info','speech-service','Đồng bộ từ âm thanh sẽ dùng dịch vụ nhận dạng; chọn phụ đề thủ công để tự chỉnh mốc và chữ.');
  return {ready:!issues.some(x=>x.level==='error'),duration:Math.round(duration*1000)/1000,issues,score:Math.max(0,100-issues.filter(x=>x.level==='error').length*30-issues.filter(x=>x.level==='warning').length*8)};
 }
 return {inspect};
});
