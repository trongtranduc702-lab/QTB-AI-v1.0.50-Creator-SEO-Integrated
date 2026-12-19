'use strict';

const openai = require('./openai-core');
const servicePricing=require('./service-pricing');
const outputDirector = require('./output-director');

const CAMERA_MOVES = ['static','push_in','pull_out','pan_left','pan_right','tilt_up','tilt_down','tracking','parallax','handheld','whip_left','whip_right','crash_zoom'];
const MOTION_MODES = ['clean','dynamic','cinematic','viral'];
const TRANSITIONS = ['cut','fade','slide_left','slide_right','zoom','whip'];
const ROLES = ['hook','body','ending'];
const MUSIC_MOODS = ['auto','chill','cinematic','energetic','news','dramatic','none'];
const CAPTION_STYLES = ['tiktok','clean','minimal','karaoke'];
const VOICES = ['coral','alloy','verse','sage','marin','cedar'];

const DIRECTOR_SCHEMA = {
  type:'object', additionalProperties:false,
  properties:{
    title:{type:'string'},
    hook:{type:'string'},
    summary:{type:'string'},
    strategy:{type:'string'},
    suggestedTemplateId:{type:'string'},
    suggestedVoice:{type:'string',enum:VOICES},
    suggestedMusicMood:{type:'string',enum:MUSIC_MOODS},
    suggestedCaptionStyle:{type:'string',enum:CAPTION_STYLES},
    scenes:{
      type:'array', minItems:3, maxItems:18,
      items:{
        type:'object', additionalProperties:false,
        properties:{
          sceneRole:{type:'string',enum:ROLES},
          seconds:{type:'number'},
          headline:{type:'string'},
          narration:{type:'string'},
          visualBrief:{type:'string'},
          assetQuery:{type:'string'},
          cameraMove:{type:'string',enum:CAMERA_MOVES},
          cameraIntensity:{type:'number'},
          motionMode:{type:'string',enum:MOTION_MODES},
          transition:{type:'string',enum:TRANSITIONS}
        },
        required:['sceneRole','seconds','headline','narration','visualBrief','assetQuery','cameraMove','cameraIntensity','motionMode','transition']
      }
    }
  },
  required:['title','hook','summary','strategy','suggestedTemplateId','suggestedVoice','suggestedMusicMood','suggestedCaptionStyle','scenes']
};

const REGENERATE_SCHEMA = {
  type:'object', additionalProperties:false,
  properties:{
    sceneRole:{type:'string',enum:ROLES},
    seconds:{type:'number'},
    headline:{type:'string'},
    narration:{type:'string'},
    visualBrief:{type:'string'},
    assetQuery:{type:'string'},
    cameraMove:{type:'string',enum:CAMERA_MOVES},
    cameraIntensity:{type:'number'},
    motionMode:{type:'string',enum:MOTION_MODES},
    transition:{type:'string',enum:TRANSITIONS},
    changeNote:{type:'string'}
  },
  required:['sceneRole','seconds','headline','narration','visualBrief','assetQuery','cameraMove','cameraIntensity','motionMode','transition','changeNote']
};

const clamp = (n,min,max,fallback) => {
  n=Number(n); return Number.isFinite(n) ? Math.min(max,Math.max(min,n)) : fallback;
};
const text = (v,max=4000) => String(v||'').replace(/\r/g,'').trim().slice(0,max);

function cleanTemplateIds(templateIds){
  return Array.from(new Set((templateIds||[]).map(String).map(x=>x.trim()).filter(Boolean))).slice(0,80);
}

function normalizeScene(scene,index,count,target){
  const role=index===0?'hook':index===count-1?'ending':'body';
  const defaultSeconds=Math.max(1.2,Math.min(8,target/Math.max(3,count)));
  return {
    id:String(scene?.id||`director-${index+1}`),
    sceneRole:ROLES.includes(scene?.sceneRole) ? (index===0?'hook':index===count-1?'ending':scene.sceneRole) : role,
    seconds:Number(clamp(scene?.seconds,1.2,12,defaultSeconds).toFixed(2)),
    headline:text(scene?.headline,160),
    narration:text(scene?.narration,900),
    visualBrief:text(scene?.visualBrief,500),
    assetQuery:text(scene?.assetQuery,180),
    cameraMove:CAMERA_MOVES.includes(scene?.cameraMove)?scene.cameraMove:'static',
    cameraIntensity:Number(clamp(scene?.cameraIntensity,0.2,1,0.6).toFixed(2)),
    motionMode:MOTION_MODES.includes(scene?.motionMode)?scene.motionMode:'clean',
    transition:TRANSITIONS.includes(scene?.transition)?scene.transition:'cut',
    locked:Boolean(scene?.locked)
  };
}

function fitTimeline(scenes,target){
  const list=(scenes||[]).slice(0,18);
  if(!list.length) return [];
  const raw=list.map((s,i)=>normalizeScene(s,i,list.length,target));
  const sum=raw.reduce((a,s)=>a+s.seconds,0)||1;
  const ratio=Math.min(1.35,Math.max(0.6,target/sum));
  let cursor=0;
  return raw.map((s,i)=>{
    let seconds=Number(clamp(s.seconds*ratio,1.2,12,s.seconds).toFixed(2));
    if(i===raw.length-1){
      const remaining=Math.max(1.2,target-cursor);
      seconds=Number(Math.min(12,remaining).toFixed(2));
    }
    const start=Number(cursor.toFixed(2));
    const end=Number((cursor+seconds).toFixed(2));
    cursor=end;
    return {...s,start,end};
  });
}

function fallbackDirector({article,duration=60,topic='auto',templateIds=[],style={},pace='medium',ratio='9:16'}){
  const clean=text(article,30000);
  const autoTemplate=outputDirector.chooseTemplate(templateIds,{text:clean,topic,style:JSON.stringify(style||{}),pace,ratio});
  const sentences=clean.split(/(?<=[.!?…])\s+|\n+/).map(x=>x.trim()).filter(Boolean);
  const count=Math.max(3,Math.min(12,Math.round(duration/5)));
  const scenes=Array.from({length:count},(_,i)=>({
    sceneRole:i===0?'hook':i===count-1?'ending':'body',
    seconds:duration/count,
    headline:(sentences[i%sentences.length]||clean).slice(0,90),
    narration:sentences[i%sentences.length]||clean.slice(0,320),
    visualBrief:`Minh họa rõ ý cho cảnh ${i+1}, chủ đề ${topic==='auto'?'nội dung chính':topic}.`,
    assetQuery:(sentences[i%sentences.length]||topic||'video').split(/\s+/).slice(0,8).join(' '),
    cameraMove:i===0?'push_in':i===count-1?'pull_out':'static',
    cameraIntensity:i===0?0.72:0.52,
    motionMode:i===0?'dynamic':'clean',
    transition:i===0?'zoom':'cut'
  }));
  return {
    title:(sentences[0]||'Video mới').slice(0,100),
    hook:(sentences[0]||clean).slice(0,140),
    summary:'Storyboard nháp local. Cấu hình OPENAI_API_KEY để Scene Director phân tích sâu và viết lại từng cảnh.',
    strategy:'fallback-local',
    suggestedTemplateId:autoTemplate.id||'',
    suggestedVoice:'coral',suggestedMusicMood:'auto',suggestedCaptionStyle:'tiktok',
    scenes:outputDirector.polishPlan(fitTimeline(scenes,duration),{templateId:autoTemplate.id||'',pace,allowedTransitions:TRANSITIONS,allowedCameraMoves:CAMERA_MOVES}),
    ai:false
  };
}

async function makePlan(opts={}){
  const article=text(opts.article,30000);
  if(article.length<30) throw new Error('Nội dung quá ngắn. Hãy nhập ít nhất khoảng 30 ký tự.');
  const duration=clamp(opts.duration,15,60,60);
  const topic=text(opts.topic||'auto',40);
  const brandName=text(opts.brandName,120);
  const ratio=['9:16','16:9','1:1','4:5'].includes(opts.ratio)?opts.ratio:'9:16';
  const templateIds=cleanTemplateIds(opts.templateIds);
  if(!openai.isConfigured()) return fallbackDirector({article,duration,topic,templateIds,style:opts.style||{},pace:String(opts.pace||'medium'),ratio});
  const prompt=`Bạn là AI Scene Director cho QTB.AI. Hãy biến nội dung thành storyboard short-video có thể chỉnh sửa trước khi render.\n\n`+
    `Nội dung: ${article}\n\n`+
    `Mục tiêu: ${duration}s, tỉ lệ ${ratio}, chủ đề ${topic}, thương hiệu ${brandName||'không chỉ định'}.\n`+
    `Phong cách người dùng: ${text(JSON.stringify(opts.style||{}),6000)}\n`+
    `Template có thể dựng thật: ${templateIds.length?templateIds.join(', '):'không có danh sách; trả suggestedTemplateId rỗng'}. `+
    `suggestedTemplateId PHẢI là một id đúng trong danh sách hoặc chuỗi rỗng.\n`+
    `Hãy tạo 3-18 cảnh, tổng thời lượng gần ${duration}s. Cảnh đầu là hook, cảnh cuối ending. Headline ngắn, narration tự nhiên, visualBrief mô tả hình cần có, assetQuery là cụm từ ngắn để tìm B-roll. `+
    `Không bịa dữ kiện ngoài nội dung. Camera/motion/transition phải có chủ đích và tránh hiệu ứng mạnh liên tục. B-roll phải mô tả đúng chủ thể + hành động + bối cảnh của từng câu, không dùng một từ khóa chủ đề chung cho nhiều cảnh. `+
    `Transition phải có ngữ nghĩa: cut cho tiếp nối, fade cho đổi chủ đề/nhịp, slide cho tiến trình/đối chiếu, zoom/whip chỉ cho cú nhấn. Nếu là tin tức ưu tiên clean; nếu viral có thể dynamic nhưng vẫn dễ đọc. Trả đúng JSON schema.`;
  const result=await openai.responsesJson({prompt,schema:DIRECTOR_SCHEMA,schemaName:'qtb_scene_director_plan'});
  const billing=servicePricing.openAiTextUsageQuote({model:result.raw?.model||process.env.OPENAI_TEXT_MODEL||'gpt-5.6',usage:result.raw?.usage});
  const data=result.json||{};
  const aiSuggested=templateIds.includes(String(data.suggestedTemplateId||''))?String(data.suggestedTemplateId):'';
  const deterministic=outputDirector.chooseTemplate(templateIds,{text:article,topic,style:JSON.stringify(opts.style||{}),pace:String(opts.pace||'medium'),ratio});
  const suggested=aiSuggested||deterministic.id||'';
  return {
    title:text(data.title,140),hook:text(data.hook,220),summary:text(data.summary,500),strategy:text(data.strategy,700),
    suggestedTemplateId:suggested,
    suggestedVoice:VOICES.includes(data.suggestedVoice)?data.suggestedVoice:'coral',
    suggestedMusicMood:MUSIC_MOODS.includes(data.suggestedMusicMood)?data.suggestedMusicMood:'auto',
    suggestedCaptionStyle:CAPTION_STYLES.includes(data.suggestedCaptionStyle)?data.suggestedCaptionStyle:'tiktok',
    scenes:outputDirector.polishPlan(fitTimeline(data.scenes,duration),{templateId:suggested,pace:String(opts.pace||'medium'),allowedTransitions:TRANSITIONS,allowedCameraMoves:CAMERA_MOVES}),ai:true,billing
  };
}

async function regenerateScene(opts={}){
  const scene=opts.scene&&typeof opts.scene==='object'?opts.scene:null;
  if(!scene) throw new Error('Scene không hợp lệ.');
  const duration=clamp(opts.duration,15,60,60);
  if(!openai.isConfigured()){
    const fallback=normalizeScene({...scene,headline:`${text(scene.headline,120)} · bản mới`,locked:false},Number(opts.index)||0,Math.max(3,Number(opts.count)||3),duration);
    return {...fallback,changeNote:'OpenAI chưa cấu hình; chỉ tạo biến thể local an toàn.',ai:false};
  }
  const prompt=`Bạn là AI Scene Director. Viết lại MỘT cảnh trong storyboard, không sửa các cảnh đã khóa.\n`+
    `Nội dung gốc: ${text(opts.article,12000)}\n`+
    `Mục tiêu chỉnh: ${text(opts.instruction||'Làm cảnh rõ hơn, cuốn hút hơn và không lặp ý.',1000)}\n`+
    `Scene hiện tại: ${text(JSON.stringify(scene),5000)}\n`+
    `Scene trước: ${text(JSON.stringify(opts.previous||{}),2500)}\nScene sau: ${text(JSON.stringify(opts.next||{}),2500)}\n`+
    `Giữ vai trò scene (${scene.sceneRole||'body'}), thời lượng 1.2-12s, không thêm dữ kiện không có trong nội dung. Trả đúng JSON schema.`;
  const result=await openai.responsesJson({prompt,schema:REGENERATE_SCHEMA,schemaName:'qtb_scene_director_regenerate'});
  const billing=servicePricing.openAiTextUsageQuote({model:result.raw?.model||process.env.OPENAI_TEXT_MODEL||'gpt-5.6',usage:result.raw?.usage});
  const clean=normalizeScene({...result.json,id:scene.id,locked:false},Number(opts.index)||0,Math.max(3,Number(opts.count)||3),duration);
  return {...clean,changeNote:text(result.json.changeNote,400),ai:true,billing};
}

function quotePlan(opts={}){
  if(!openai.isConfigured())return {provider:'local-fallback',coins:0};
  return {provider:'openai',...servicePricing.openAiTextQuote({promptChars:text(opts.article,30000).length+String(JSON.stringify(opts.style||{})).length+6000,model:process.env.OPENAI_TEXT_MODEL||'gpt-5.6',expectedOutputTokens:4200})};
}
function quoteRegenerate(opts={}){
  if(!openai.isConfigured())return {provider:'local-fallback',coins:0};
  const chars=text(opts.article,12000).length+text(opts.instruction||'',1000).length+JSON.stringify(opts.scene||{}).length+JSON.stringify(opts.previous||{}).length+JSON.stringify(opts.next||{}).length+3500;
  return {provider:'openai',...servicePricing.openAiTextQuote({promptChars:chars,model:process.env.OPENAI_TEXT_MODEL||'gpt-5.6',expectedOutputTokens:1800})};
}

module.exports={makePlan,regenerateScene,quotePlan,quoteRegenerate,fitTimeline,DIRECTOR_SCHEMA,REGENERATE_SCHEMA};
