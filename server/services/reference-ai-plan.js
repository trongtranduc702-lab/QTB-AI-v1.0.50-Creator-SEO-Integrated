'use strict';
const ROLES=['hook','product','benefit','demo','cta','other'];
const CAMERAS=['static','push_in','pull_out','pan_left','pan_right'];
const TRANSITIONS=['cut','fade','slide_left','slide_right'];
function fail(message,status=400){const e=Error(message);e.status=status;throw e}
function cleanInput(raw){
 const brief=typeof raw?.brief==='string'?raw.brief.trim():'';
 if(brief.length<30||brief.length>4000)fail('Thông tin sản phẩm/chủ đề cần từ 30 đến 4.000 ký tự.');
 const duration=Number(raw.duration);if(![30,45,60].includes(duration))fail('Chọn thời lượng 30, 45 hoặc 60 giây.');
 const ratio=String(raw.ratio||'9:16');if(!['9:16','16:9','1:1','4:5'].includes(ratio))fail('Khung hình không hợp lệ.');
 return {brief,duration,ratio};
}
function planCount(reference,duration){return Math.max(3,Math.ceil(duration/12),Math.min(10,reference.scenes.length))}
const string=maxLength=>({type:'string',maxLength});
function object(properties){return {type:'object',additionalProperties:false,properties,required:Object.keys(properties)}}
function schemaFor(reference,duration){const count=planCount(reference,duration);return object({
 summary:string(600),
 observations:{type:'array',minItems:reference.scenes.length,maxItems:reference.scenes.length,items:object({index:{type:'integer'},description:string(280),role:{type:'string',enum:ROLES},evidence:string(220),confidence:{type:'string',enum:['low','medium','high']}})},
 storyboard:object({title:string(120),hook:string(200),strategy:string(500),scenes:{type:'array',minItems:count,maxItems:count,items:object({headline:string(120),narration:string(400),visualBrief:string(400),assetQuery:string(160),cameraMove:{type:'string',enum:CAMERAS},transition:{type:'string',enum:TRANSITIONS}})}})
})}
function timings(reference,count,duration){
 const cumulative=[0,...reference.scenes.map(s=>s.end)];
 function at(x){const i=Math.floor(x),fraction=x-i;return i>=reference.scenes.length?reference.duration:cumulative[i]+fraction*(cumulative[i+1]-cumulative[i])}
 const weights=Array.from({length:count},(_,i)=>Math.max(.001,at((i+1)*reference.scenes.length/count)-at(i*reference.scenes.length/count)));
 const values=weights.map(()=>1.2);let remaining=duration-count*1.2;
 for(let pass=0;pass<30&&remaining>.000001;pass++){const candidates=values.map((v,i)=>v<12-.000001?i:-1).filter(i=>i>=0),sum=candidates.reduce((n,i)=>n+weights[i],0);if(!sum)break;const before=remaining;for(const i of candidates){const add=Math.min(12-values[i],before*weights[i]/sum);values[i]+=add;remaining-=add}}
 let cursor=0;return values.map((v,i)=>{const start=cursor,end=i===count-1?duration:Math.round((cursor+v)*1000)/1000;cursor=end;return {start,end,seconds:Math.round((end-start)*1000)/1000}});
}
function text(value,max){if(typeof value!=='string'||value.length>max||!value.trim())fail('AI trả nội dung thiếu hoặc vượt giới hạn.',502);return value.trim()}
function normalize(raw,reference,input){
 if(!raw||!Array.isArray(raw.observations)||raw.observations.length!==reference.scenes.length)fail('AI chưa giải thích đủ các cảnh.',502);
 const observations=raw.observations.map((s,i)=>{if(s.index!==i||!ROLES.includes(s.role)||!['low','medium','high'].includes(s.confidence))fail('AI trả thứ tự/vai trò cảnh không hợp lệ.',502);return {index:i,start:reference.scenes[i].start,end:reference.scenes[i].end,description:text(s.description,280),role:s.role,evidence:text(s.evidence,220),confidence:s.confidence}});
 const count=planCount(reference,input.duration),story=raw.storyboard;
 if(!Array.isArray(story?.scenes)||story.scenes.length!==count)fail('Số cảnh storyboard không hợp lệ.',502);
 const time=timings(reference,count,input.duration);
 const scenes=story.scenes.map((s,i)=>{if(!CAMERAS.includes(s.cameraMove)||!TRANSITIONS.includes(s.transition))fail('Chuyển động AI đề xuất không được hỗ trợ.',502);return {id:'reference-ai-'+i,sceneRole:i===0?'hook':i===count-1?'ending':'body',...time[i],headline:text(s.headline,120),narration:text(s.narration,400),visualBrief:text(s.visualBrief,400),assetQuery:text(s.assetQuery,160),cameraMove:s.cameraMove,cameraIntensity:.5,motionMode:'clean',transition:s.transition,locked:false}});
 return {summary:text(raw.summary,600),observations,plan:{title:text(story.title,120),hook:text(story.hook,200),summary:'Bản nháp từ ảnh đại diện video mẫu và thông tin của bạn. Kiểm tra lại mọi nhận định trước khi sử dụng.',strategy:text(story.strategy,500),suggestedTemplateId:'',suggestedVoice:'coral',suggestedMusicMood:'auto',suggestedCaptionStyle:'clean',scenes,totalSeconds:input.duration,ratio:input.ratio,article:input.brief,ai:true},limitations:'AI chỉ xem ảnh đại diện, không nghe âm thanh hoặc xem đầy đủ chuyển động. Vai trò và mô tả cảnh là nhận định cần kiểm tra lại.'};
}
function editablePlan(raw,reference,input){
 const count=planCount(reference,input.duration);if(!Array.isArray(raw?.scenes)||raw.scenes.length!==count)fail('Giữ nguyên số cảnh hoặc tạo một bản nháp AI mới.');
 const time=timings(reference,count,input.duration);
 return {title:text(raw.title,120),hook:text(raw.hook,200),summary:String(raw.summary||'').slice(0,600),strategy:String(raw.strategy||'').slice(0,500),ratio:input.ratio,totalSeconds:input.duration,scenes:raw.scenes.map((s,i)=>{
  if(!CAMERAS.includes(s.cameraMove)||!TRANSITIONS.includes(s.transition))fail('Chuyển động bản nháp không hợp lệ.');
  return {...time[i],sceneRole:i===0?'hook':i===count-1?'ending':'body',headline:text(s.headline,120),narration:text(s.narration,400),visualBrief:text(s.visualBrief,400),assetQuery:String(s.assetQuery||'').slice(0,160),cameraMove:s.cameraMove,cameraIntensity:.5,motionMode:'clean',transition:s.transition};
 })};
}
module.exports={cleanInput,schemaFor,normalize,timings,planCount,editablePlan,fail};
