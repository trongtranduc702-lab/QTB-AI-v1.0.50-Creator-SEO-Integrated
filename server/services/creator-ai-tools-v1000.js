const openai = require('./openai-core');
const pricing = require('./service-pricing');

const TOOLS = Object.freeze({
  script: { label: 'AI Script Writer' },
  hook: { label: 'AI Hook Generator' },
  title: { label: 'AI Title Generator' },
  thumbnail: { label: 'AI Thumbnail Generator' },
  caption: { label: 'AI Caption Generator' },
  hashtags: { label: 'AI Hashtag Generator' },
  seo: { label: 'AI SEO Score' },
  rewrite: { label: 'AI Rewrite' },
  translate: { label: 'AI Translate' },
  shorten: { label: 'AI Shorten' },
  expand: { label: 'AI Expand' },
});

const clean=(v,n=12000)=>String(v??'').replace(/\u0000/g,'').trim().slice(0,n);
const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))?Math.min(max,Math.max(min,Number(n))):fallback;
const words=s=>clean(s).split(/\s+/).filter(Boolean);
const uniq=arr=>[...new Set((arr||[]).map(x=>clean(x,160)).filter(Boolean))];

function context(input={}){
  return {
    platform: clean(input.platform,40)||'tiktok',
    language: clean(input.language,60)||'vi',
    tone: clean(input.tone,240)||'rõ ràng, tự nhiên, cuốn hút',
    brand: clean(input.brand,160),
    audience: clean(input.audience,240),
    goal: clean(input.goal,240),
    targetSeconds: clamp(input.targetSeconds,5,600,60),
  };
}

function sourceText(input={}){
  const s=clean(input.text,12000);
  if(s.length<2){const e=new Error('Hãy nhập nội dung để AI xử lý.');e.status=400;throw e;}
  return s;
}

function sentenceChunks(text){
  const list=clean(text).split(/(?<=[.!?…])\s+|\n+/).map(x=>x.trim()).filter(Boolean);
  return list.length?list:[clean(text)];
}
function firstWords(text,count){return words(text).slice(0,count).join(' ');}
function hashtagToken(s){return clean(s,80).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'').slice(0,36);}

function local(tool,text,ctx){
  const chunks=sentenceChunks(text); const first=chunks[0]||text; const brand=ctx.brand?`${ctx.brand}: `:'';
  const baseTags=uniq(['#qtbai',`#${hashtagToken(ctx.platform)||'social'}`,ctx.brand?`#${hashtagToken(ctx.brand)}`:'',...words(text).filter(w=>w.length>5).slice(0,5).map(w=>`#${hashtagToken(w)}`)]).slice(0,12);
  if(tool==='hook'){
    const core=firstWords(first,18)||firstWords(text,18);
    return {text:core,variants:uniq([
      `Điều ít người để ý: ${core}`,
      `Nếu bạn chỉ nhớ một điều, hãy nhớ điều này: ${core}`,
      `Đây là lý do ${core.charAt(0).toLowerCase()+core.slice(1)}`,
      `${core} — và phần sau mới là điều đáng chú ý.`
    ]).slice(0,5),hashtags:[],score:null,notes:['Local fallback: hook được tạo theo mẫu an toàn; cấu hình OPENAI_API_KEY để có biến thể sâu hơn.']};
  }
  if(tool==='title'){
    const core=firstWords(first,12)||'Nội dung mới';
    return {text:`${brand}${core}`.slice(0,100),variants:uniq([`${brand}${core}`,`${core}: điều bạn cần biết`,`${core} trong ${ctx.targetSeconds} giây`,`3 ý chính về ${core}`]).slice(0,6),hashtags:[],score:null,notes:[]};
  }
  if(tool==='thumbnail'){
    const core=firstWords(first,16)||'Nội dung nổi bật';
    const overlay=firstWords(core,6).toUpperCase();
    const prompt=`Social video thumbnail for ${ctx.platform}, high contrast editorial composition, clear single focal subject representing: ${core}. Dark premium background with subtle purple-violet accents, cinematic lighting, clean negative space for Vietnamese headline "${overlay}", no logos, no watermark, readable at small size.`;
    return {text:prompt,variants:uniq([prompt,`${prompt} Use a close-up focal subject and stronger depth separation.`,`${prompt} Use a minimal graphic composition with one bold symbolic object.`]).slice(0,3),hashtags:[],score:null,notes:['Prompt thumbnail đã sẵn sàng. Nếu OpenAI Image được cấu hình, Creator có thể tạo ảnh thật và sẽ trừ Credits theo AI job.']};
  }
  if(tool==='caption'){
    const body=chunks.slice(0,3).join(' ').slice(0,780);
    return {text:`${body}${ctx.goal?`\n\n${ctx.goal}`:''}\n\n${baseTags.join(' ')}`.trim(),variants:[],hashtags:baseTags,score:null,notes:[]};
  }
  if(tool==='hashtags') return {text:baseTags.join(' '),variants:[],hashtags:baseTags,score:null,notes:[]};
  if(tool==='seo'){
    const wc=words(text).length, hasTitle=first.length>=18, hasNumbers=/\d/.test(text), hasQuestion=/\?/.test(text), hasCta=/(xem|đăng ký|theo dõi|lưu|chia sẻ|comment|bình luận|subscribe|follow)/i.test(text);
    const score=Math.max(35,Math.min(96,45+(wc>=60?14:wc>=25?8:2)+(hasTitle?10:0)+(hasNumbers?8:0)+(hasQuestion?8:0)+(hasCta?10:0)));
    const notes=[]; if(wc<25)notes.push('Nội dung hơi ngắn; thêm ngữ cảnh hoặc lợi ích cụ thể.'); if(!hasQuestion)notes.push('Có thể thử một câu hỏi/hook để tăng ý định xem tiếp.'); if(!hasCta)notes.push('Thêm CTA ngắn nếu mục tiêu là tương tác/chuyển đổi.'); if(!notes.length)notes.push('Cấu trúc cơ bản đã ổn; nên kiểm tra lại keyword theo nền tảng thực tế.');
    return {text:`SEO/readability score: ${score}/100`,variants:[],hashtags:baseTags,score,notes};
  }
  if(tool==='shorten'){
    const target=Math.max(30,Math.min(Math.round(words(text).length*.58),220));
    const out=words(text).slice(0,target).join(' ')+(words(text).length>target?'…':'');
    return {text:out,variants:[],hashtags:[],score:null,notes:[`Rút từ ${words(text).length} còn khoảng ${words(out).length} từ.`]};
  }
  if(tool==='expand'){
    const out=`${text}\n\nĐiểm chính: ${chunks.slice(0,3).join(' ')}\n\nGợi ý triển khai: mở bằng một hook ngắn, đưa dữ kiện quan trọng lên sớm, sau đó kết bằng CTA phù hợp với ${ctx.platform}.`;
    return {text:out.slice(0,12000),variants:[],hashtags:[],score:null,notes:['Local fallback chỉ mở rộng cấu trúc; AI sẽ cho bản tự nhiên hơn khi có API key.']};
  }
  if(tool==='translate'){
    if(/^vi(?:-|$)/i.test(ctx.language)) return {text,variants:[],hashtags:[],score:null,notes:['Ngôn ngữ đích đang là tiếng Việt nên local fallback giữ nguyên nội dung.']};
    return {text,variants:[],hashtags:[],score:null,notes:[`Chưa có dịch máy local đáng tin cậy sang ${ctx.language}. Cấu hình OPENAI_API_KEY để dịch tự động; nội dung gốc được giữ nguyên.`]};
  }
  if(tool==='rewrite'){
    const out=chunks.map((x,i)=>i===0?x:`${i===chunks.length-1?'Cuối cùng':'Tiếp theo'}, ${x.charAt(0).toLowerCase()+x.slice(1)}`).join(' ');
    return {text:out,variants:[],hashtags:[],score:null,notes:['Local rewrite chỉ làm mượt cấu trúc cơ bản.']};
  }
  // script
  const desired=Math.max(3,Math.min(12,Math.round(ctx.targetSeconds/6)));
  const lines=[];
  for(let i=0;i<desired;i++){
    const src=chunks[i%chunks.length]||text;
    if(i===0) lines.push(`[HOOK] ${firstWords(src,24)}`);
    else if(i===desired-1) lines.push(`[CTA] ${firstWords(src,24)}${ctx.goal?` — ${ctx.goal}`:''}`);
    else lines.push(`[CẢNH ${i+1}] ${firstWords(src,28)}`);
  }
  return {text:lines.join('\n'),variants:[],hashtags:baseTags,score:null,notes:[`Local fallback tạo ${desired} nhịp cho video khoảng ${ctx.targetSeconds}s.`]};
}

const schema={type:'object',additionalProperties:false,properties:{
  text:{type:'string'},
  variants:{type:'array',maxItems:8,items:{type:'string'}},
  hashtags:{type:'array',maxItems:20,items:{type:'string'}},
  score:{type:['number','null']},
  notes:{type:'array',maxItems:12,items:{type:'string'}}
},required:['text','variants','hashtags','score','notes']};

function promptFor(tool,text,ctx){
  const label=TOOLS[tool]?.label||tool;
  const instructions={
    script:'Viết script video có nhịp Hook → Body → CTA, chia dòng dễ đưa vào storyboard. Không bịa dữ kiện.',
    hook:'Tạo 4-6 hook ngắn, cụ thể, không clickbait sai sự thật.',
    title:'Tạo 4-6 tiêu đề ngắn, rõ lợi ích/chủ đề, phù hợp nền tảng.',
    thumbnail:'Viết prompt thumbnail thật chi tiết cho AI image: một chủ thể chính, bố cục rõ, tương phản cao, chừa negative space cho headline rất ngắn; không logo/watermark và không bịa người/thương hiệu.',
    caption:'Viết caption tự nhiên, có CTA phù hợp và không nhồi hashtag.',
    hashtags:'Tạo hashtag liên quan trực tiếp nội dung, ưu tiên chất lượng hơn số lượng.',
    seo:'Chấm điểm 0-100 dựa trên clarity, hook, keyword coverage, intent, CTA; nêu gợi ý cụ thể. Không tuyên bố đây là dữ liệu SEO từ nền tảng.',
    rewrite:'Viết lại mượt hơn nhưng giữ nguyên ý và dữ kiện.',
    translate:`Dịch tự nhiên sang ${ctx.language}; giữ nguyên tên riêng và số liệu.`,
    shorten:'Rút gọn khoảng 40%, giữ luận điểm và dữ kiện quan trọng.',
    expand:'Mở rộng có cấu trúc, thêm giải thích nhưng không tự bịa số liệu/dữ kiện mới.'
  }[tool]||'Xử lý nội dung theo yêu cầu.';
  return `Bạn là QTB.AI Creator Tools. Tác vụ: ${label}.\n${instructions}\n\nNGỮ CẢNH: platform=${ctx.platform}; language=${ctx.language}; tone=${ctx.tone}; brand=${ctx.brand||'-'}; audience=${ctx.audience||'-'}; goal=${ctx.goal||'-'}; target=${ctx.targetSeconds}s.\n\nQUY TẮC: trả JSON đúng schema; text là kết quả chính; variants dùng khi có nhiều lựa chọn; hashtags chỉ là chuỗi bắt đầu bằng #; score chỉ dùng cho SEO nếu phù hợp, tác vụ khác để null; notes ngắn gọn bằng tiếng Việt.\n\nNỘI DUNG:\n${text}`;
}

function sanitizeResult(raw,tool){
  const result={
    text:clean(raw?.text,12000),
    variants:uniq(Array.isArray(raw?.variants)?raw.variants:[]).slice(0,8),
    hashtags:uniq(Array.isArray(raw?.hashtags)?raw.hashtags:[]).map(x=>x.startsWith('#')?x:`#${hashtagToken(x)}`).filter(x=>x.length>1).slice(0,20),
    score:tool==='seo'&&Number.isFinite(Number(raw?.score))?clamp(raw.score,0,100,0):null,
    notes:uniq(Array.isArray(raw?.notes)?raw.notes:[]).slice(0,12),
  };
  return result;
}

async function run(tool,input={}){
  tool=String(tool||'').trim(); if(!TOOLS[tool]){const e=new Error('Creator AI tool không hợp lệ.');e.status=400;throw e;}
  const text=sourceText(input); const ctx=context(input.context||input);
  if(!openai.isConfigured()) return {tool,label:TOOLS[tool].label,provider:'local-fallback',ai:false,result:sanitizeResult(local(tool,text,ctx),tool),context:ctx};
  const prompt=promptFor(tool,text,ctx);
  const out=await openai.responsesJson({prompt,schema,schemaName:`qtb_creator_${tool}_v1000`});
  const model=out.raw?.model||process.env.OPENAI_TEXT_MODEL||'gpt-5.6';
  return {tool,label:TOOLS[tool].label,provider:'openai',model,ai:true,usage:pricing.openAiTextUsageQuote({model,usage:out.raw?.usage}),result:sanitizeResult(out.json,tool),context:ctx};
}

function quote(tool,input={}){
  if(!TOOLS[String(tool||'')]){const e=new Error('Creator AI tool không hợp lệ.');e.status=400;throw e;}
  if(!openai.isConfigured())return {provider:'local-fallback',coins:0};
  const text=sourceText(input),ctx=context(input.context||input),prompt=promptFor(tool,text,ctx);
  return {provider:'openai',...pricing.openAiTextQuote({promptChars:prompt.length,model:process.env.OPENAI_TEXT_MODEL||'gpt-5.6',expectedOutputTokens:1800})};
}

function status(){return {version:'10.00.0',openaiReady:openai.isConfigured(),mode:openai.isConfigured()?'openai':'local-fallback',tools:Object.entries(TOOLS).map(([id,x])=>({id,label:x.label}))};}

module.exports={TOOLS,run,quote,status,local,context};
