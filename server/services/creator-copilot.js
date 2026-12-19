const openai = require('./openai-core');
const pricing = require('./service-pricing');

const ACTION_TYPES = new Set([
  'set_project_duration','set_ratio','set_template','set_caption_style','set_music_mood',
  'set_voice','patch_scene','duplicate_scene','delete_scene','move_scene','set_asset_query','set_scene_lock'
]);

const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))?Math.min(max,Math.max(min,Number(n))):fallback;
const text=(v,max=500)=>String(v??'').trim().slice(0,max);
const normIndex=(v,count)=>Math.max(0,Math.min(Math.max(0,count-1),Math.round(Number(v)||0)));

function sanitizeContext(input={}){
  const scenes=Array.isArray(input.scenes)?input.scenes.slice(0,24).map((s,i)=>({
    index:i,id:text(s?.id,80)||`scene-${i+1}`,locked:Boolean(s?.locked),sceneRole:text(s?.sceneRole,20)||'body',
    start:clamp(s?.start,0,7200,0),end:clamp(s?.end,0,7200,0),caption:text(s?.caption,500),headline:text(s?.headline,240),
    narration:text(s?.narration,900),assetQuery:text(s?.assetQuery,240),assetId:text(s?.assetId,120),cameraMove:text(s?.cameraMove,40),
    transition:text(s?.transition,40),effect:text(s?.effect,40)
  })):[];
  return {
    projectId:text(input.projectId,160),projectName:text(input.projectName,160),article:text(input.article,5000),
    duration:clamp(input.duration,5,600,60),ratio:['9:16','16:9','1:1','4:5'].includes(input.ratio)?input.ratio:'9:16',
    templateId:text(input.templateId,160),captionStyle:text(input.captionStyle,80),musicMood:text(input.musicMood,80),
    voice:input.voice&&typeof input.voice==='object'?{mode:text(input.voice.mode,30),voiceId:text(input.voice.voiceId,80),speed:clamp(input.voice.speed,.5,2,1),volume:clamp(input.voice.volume,0,2,1)}:{},
    scenes
  };
}

function localPlan(command,ctx){
  const q=text(command,1200); const lower=q.toLowerCase(); const actions=[]; const notes=[];
  let m=lower.match(/(?:còn|xuống|thành)\s*(\d{1,3})\s*(?:giây|s\b)/i);
  if(m){const seconds=clamp(m[1],5,600,ctx.duration);actions.push({type:'set_project_duration',value:seconds,reason:`Đổi thời lượng project thành ${seconds}s.`});}
  m=lower.match(/scene\s*(\d{1,2})/i);
  const idx=m?normIndex(Number(m[1])-1,ctx.scenes.length):-1;
  if(idx>=0){
    const s=ctx.scenes[idx];
    if(/khóa|lock/.test(lower)) actions.push({type:'set_scene_lock',index:idx,value:true,reason:`Khóa scene ${idx+1}.`});
    if(/mở khóa|unlock/.test(lower)) actions.push({type:'set_scene_lock',index:idx,value:false,reason:`Mở khóa scene ${idx+1}.`});
    if(/xóa|delete/.test(lower)) actions.push({type:'delete_scene',index:idx,reason:`Xóa scene ${idx+1}.`});
    if(/nhân bản|duplicate/.test(lower)) actions.push({type:'duplicate_scene',index:idx,reason:`Nhân bản scene ${idx+1}.`});
    if(/b-?roll|asset|hình|video minh họa/.test(lower)){
      const query=q.replace(/.*scene\s*\d+/i,'').replace(/^(\s*[:\-–—]\s*)/,'').trim()||s.caption||s.headline||s.assetQuery||'b-roll phù hợp';
      actions.push({type:'set_asset_query',index:idx,value:text(query,240),reason:`Cập nhật từ khóa B-roll scene ${idx+1}.`});
    }
    if(/ít chữ|ngắn hơn|rút gọn/.test(lower)){
      const src=s.caption||s.headline||s.narration; const shortened=src.length>90?src.slice(0,86).replace(/\s+\S*$/,'')+'…':src;
      actions.push({type:'patch_scene',index:idx,patch:{caption:shortened},reason:`Rút gọn caption scene ${idx+1}.`});
    }
  }
  m=q.match(/(9:16|16:9|1:1|4:5)/); if(m) actions.push({type:'set_ratio',value:m[1],reason:`Đổi tỉ lệ sang ${m[1]}.`});
  if(/subtitle|phụ đề|caption/.test(lower)){
    if(/nổi bật|viral|tiktok|karaoke/.test(lower)) actions.push({type:'set_caption_style',value:/karaoke/.test(lower)?'karaoke':'tiktok',reason:'Tăng độ nổi bật phụ đề.'});
    else if(/minimal|tối giản|gọn/.test(lower)) actions.push({type:'set_caption_style',value:'minimal',reason:'Đổi phụ đề sang phong cách tối giản.'});
  }
  if(/voice|giọng/.test(lower)){
    const voiceId=/nữ/.test(lower)?'vi-female-north':/nam/.test(lower)?'vi-male-north':'vi-narrator';
    actions.push({type:'set_voice',value:{voiceId,mode:'tts'},reason:`Đổi voice sang ${voiceId}.`});
  }
  if(!actions.length) notes.push('Local Copilot chưa suy ra được thao tác an toàn từ câu lệnh này; cấu hình OPENAI_API_KEY để hiểu lệnh tự nhiên sâu hơn.');
  return {title:'Kế hoạch Copilot',summary:actions.length?`Đề xuất ${actions.length} thay đổi an toàn.`:'Chưa có thay đổi tự động.',actions,notes,ai:false};
}

const schema={type:'object',additionalProperties:false,properties:{
 title:{type:'string'},summary:{type:'string'},notes:{type:'array',items:{type:'string'}},actions:{type:'array',maxItems:20,items:{type:'object',additionalProperties:false,properties:{
  type:{type:'string',enum:[...ACTION_TYPES]},index:{type:['integer','null']},toIndex:{type:['integer','null']},value:{},patch:{type:['object','null'],additionalProperties:true},reason:{type:'string'}
 },required:['type','index','toIndex','value','patch','reason']}}
},required:['title','summary','notes','actions']};

function sanitizeAction(a,ctx){
  if(!a||!ACTION_TYPES.has(String(a.type||'')))return null; const type=String(a.type); const out={type,reason:text(a.reason,300)||type};
  const indexed=['patch_scene','duplicate_scene','delete_scene','move_scene','set_asset_query','set_scene_lock'].includes(type);
  if(indexed){out.index=normIndex(a.index,ctx.scenes.length); if(ctx.scenes[out.index]?.locked && type!=='set_scene_lock') return {...out,blocked:true,blockReason:`Scene ${out.index+1} đang khóa.`};}
  if(type==='move_scene')out.toIndex=normIndex(a.toIndex,ctx.scenes.length);
  if(type==='set_project_duration')out.value=clamp(a.value,5,600,ctx.duration);
  else if(type==='set_ratio')out.value=['9:16','16:9','1:1','4:5'].includes(a.value)?a.value:ctx.ratio;
  else if(['set_template','set_caption_style','set_music_mood','set_asset_query'].includes(type))out.value=text(a.value,type==='set_asset_query'?240:160);
  else if(type==='set_scene_lock')out.value=Boolean(a.value);
  else if(type==='set_voice')out.value={mode:text(a.value?.mode,30)||'tts',voiceId:text(a.value?.voiceId,80)||ctx.voice.voiceId||'vi-narrator',speed:clamp(a.value?.speed,.5,2,ctx.voice.speed||1),volume:clamp(a.value?.volume,0,2,ctx.voice.volume||1)};
  else if(type==='patch_scene'){
    const p=a.patch&&typeof a.patch==='object'?a.patch:{}; out.patch={};
    for(const k of ['caption','headline','narration','assetQuery','cameraMove','transition','effect']) if(p[k]!=null) out.patch[k]=text(p[k],k==='narration'?900:k==='caption'?500:240);
    if(p.start!=null)out.patch.start=clamp(p.start,0,7200,ctx.scenes[out.index]?.start||0); if(p.end!=null)out.patch.end=clamp(p.end,0,7200,ctx.scenes[out.index]?.end||0);
  }
  return out;
}

async function plan(command,inputContext={}){
  const ctx=sanitizeContext(inputContext); const cmd=text(command,1200); if(cmd.length<2)throw new Error('Hãy nhập yêu cầu cho Copilot.');
  let raw;
  if(openai.isConfigured()){
    const prompt=`Bạn là QTB Creator Copilot. Hãy biến yêu cầu của người dùng thành một kế hoạch chỉnh sửa video KHÔNG phá project.\n\nNGUYÊN TẮC:\n- Chỉ dùng action trong schema.\n- Scene locked không được sửa/xóa/di chuyển; nếu người dùng yêu cầu thì vẫn đưa action để server đánh dấu blocked.\n- Không tự tạo asset URL, không gọi shell/code, không thay đổi file hệ thống.\n- Mỗi action phải có reason ngắn bằng tiếng Việt.\n- Chỉ thay những gì người dùng yêu cầu; đừng "tối ưu" lan man.\n- Nếu yêu cầu mơ hồ, đưa notes và ít action hơn.\n\nCOMMAND:\n${cmd}\n\nPROJECT CONTEXT:\n${JSON.stringify(ctx)}`;
    const r=await openai.responsesJson({prompt,schema,schemaName:'qtb_creator_copilot_plan'}); raw={...r.json,ai:true,billing:pricing.openAiTextUsageQuote({model:r.raw?.model||process.env.OPENAI_TEXT_MODEL||'gpt-5.6',usage:r.raw?.usage})};
  } else raw=localPlan(cmd,ctx);
  const actions=(Array.isArray(raw.actions)?raw.actions:[]).map(a=>sanitizeAction(a,ctx)).filter(Boolean);
  return {version:'6.30',title:text(raw.title,160)||'Kế hoạch Copilot',summary:text(raw.summary,500),notes:(Array.isArray(raw.notes)?raw.notes:[]).map(x=>text(x,400)).filter(Boolean).slice(0,12),actions,ai:Boolean(raw.ai),...(raw.billing?{billing:raw.billing}:{}),context:{sceneCount:ctx.scenes.length,lockedScenes:ctx.scenes.filter(s=>s.locked).map(s=>s.index+1)}};
}

function quote(command,inputContext={}){
  if(!openai.isConfigured())return {provider:'local-fallback',coins:0};
  const ctx=sanitizeContext(inputContext);
  const cmd=text(command,1200);
  if(cmd.length<2)throw new Error('Hãy nhập yêu cầu cho Copilot.');
  const prompt=`${cmd}\n${JSON.stringify(ctx)}`;
  return {provider:'openai',...pricing.openAiTextQuote({promptChars:prompt.length+4000,model:process.env.OPENAI_TEXT_MODEL||'gpt-5.6',expectedOutputTokens:2400})};
}

module.exports={ACTION_TYPES,sanitizeContext,plan,quote,localPlan};
