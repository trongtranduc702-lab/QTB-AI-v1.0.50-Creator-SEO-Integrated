'use strict';

/**
 * QTB.AI service pricing — single source of truth.
 *
 * Baseline economics (2026-09-25):
 * - 1 QTB Credit/Coin = 100 VND nominal.
 * - Provider cost is converted with USD_VND_RATE and multiplied by a safety/margin factor.
 * - The multiplier covers FX/tax drift, retries, storage/CPU and gross margin.
 *
 * Every value can be overridden by env without editing code.
 */
function numEnv(name, fallback){
  const raw=process.env[name];
  if(raw===undefined||raw===null||String(raw).trim()==='')return fallback;
  const n=Number(raw);return Number.isFinite(n)?n:fallback;
}
function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
const USD_VND_RATE=()=>numEnv('USD_VND_RATE',26000);
const COIN_VND=()=>numEnv('Q_COIN_VND',100);
// 3.5x means provider-cost gross margin of 71.4% before payment fees and fixed infrastructure.
// Keep the floor enforced so a stale .env value cannot silently restore underpriced calls.
const MULTIPLIER=()=>Math.max(3.5,numEnv('QTB_SERVICE_COST_MULTIPLIER',3.5));

function coinsFromUsd(usd,{min=1,multiplier=MULTIPLIER()}={}){
  const raw=Math.max(0,Number(usd)||0)*USD_VND_RATE()/Math.max(1,COIN_VND());
  return Math.max(min,Math.ceil(raw*Math.max(1,Number(multiplier)||1)));
}
function providerVnd(usd){return Math.round(Math.max(0,Number(usd)||0)*USD_VND_RATE());}
// Local render fee pays for CPU, temporary storage and queue capacity; tune against monthly VPS usage.
function localRenderQuote(durationSeconds,{baseCoins=numEnv('QTB_LOCAL_RENDER_BASE_COINS',15),coinsPerMinute=numEnv('QTB_LOCAL_RENDER_COINS_PER_MINUTE',25)}={}){
  const seconds=Math.max(1,Number(durationSeconds)||60),minutes=Math.max(1,Math.ceil(seconds/60));
  return {provider:'local',seconds,minutes,coins:Math.max(1,Math.ceil(baseCoins)+Math.ceil(coinsPerMinute)*minutes),pricingVersion:'local-render-1'};
}
function transcriptionQuote(durationSeconds){const minutes=Math.max(1,Math.ceil((Number(durationSeconds)||0)/60)),usdPerMinute=numEnv('OPENAI_STT_USD_PER_MINUTE',0.006),usd=minutes*usdPerMinute;return {provider:'openai',model:String(process.env.OPENAI_TIMESTAMP_MODEL||'whisper-1'),minutes,providerUsd:usd,providerVnd:providerVnd(usd),coins:coinsFromUsd(usd),multiplier:MULTIPLIER()}}

// Official GPT Image 2 output examples for common 1K sizes. Prompt/image-input tokens are small
// for text-to-image, so QTB's multiplier intentionally absorbs them plus retry/infra variance.
const OPENAI_IMAGE_USD=Object.freeze({
  low:Object.freeze({'1024x1024':0.006,'1024x1536':0.005,'1536x1024':0.005}),
  medium:Object.freeze({'1024x1024':0.053,'1024x1536':0.041,'1536x1024':0.041}),
  high:Object.freeze({'1024x1024':0.211,'1024x1536':0.165,'1536x1024':0.165}),
});
function imageSizeForRatio(ratio){
  const r=String(ratio||'9:16');
  if(r==='1:1')return '1024x1024';
  if(r==='16:9')return '1536x1024';
  return '1024x1536';
}
function openAiImageQuote({quality='medium',ratio='9:16',size}={}){
  const q=['low','medium','high'].includes(String(quality))?String(quality):'medium';
  const s=['1024x1024','1024x1536','1536x1024'].includes(String(size))?String(size):imageSizeForRatio(ratio);
  const usd=OPENAI_IMAGE_USD[q][s];
  return {provider:'openai',model:'gpt-image-2',quality:q,size:s,providerUsd:usd,providerVnd:providerVnd(usd),coins:coinsFromUsd(usd),multiplier:MULTIPLIER()};
}

// GPT-4o mini TTS commonly lands around $0.015/minute. For Vietnamese/video voiceover,
// 1,000 characters is a conservative ~1 minute billing unit. Env override is supported.
function openAiTtsQuote(chars){
  const c=Math.max(1,Number(chars)||0);
  const units=c/1000;
  const usdPer1000=numEnv('OPENAI_TTS_USD_PER_1000_CHARS',0.015);
  const usd=units*usdPer1000;
  return {provider:'openai',model:String(process.env.OPENAI_TTS_MODEL||'gpt-4o-mini-tts'),chars:c,billingUnits:units,providerUsd:usd,providerVnd:providerVnd(usd),coins:coinsFromUsd(usd),multiplier:MULTIPLIER()};
}

// ElevenLabs price baseline; override for the provider plan and any custom voice rates.
function elevenTtsQuote(chars){const c=Math.max(1,Number(chars)||0),units=c/1000,usdPerUnit=numEnv('ELEVENLABS_TTS_USD_PER_1000_CHARS',0.20),usd=units*usdPerUnit;return {provider:'elevenlabs',chars:c,billingUnits:units,providerUsd:usd,providerVnd:providerVnd(usd),coins:coinsFromUsd(usd),multiplier:MULTIPLIER()};}
// Vietsub uses transcription + text translation. Whisper/STT is the dominant predictable cost;
// translation allowance keeps long videos from being underpriced.
function vietsubQuote(durationSeconds){
  const minutes=Math.max(1,Math.ceil((Number(durationSeconds)||0)/60));
  const transcriptionUsdPerMin=numEnv('VIETSUB_STT_USD_PER_MINUTE',0.006);
  const translationUsdPerMin=numEnv('VIETSUB_TRANSLATION_USD_PER_MINUTE',0.004);
  const baseCoins=Math.max(0,Math.ceil(numEnv('VIETSUB_BASE_COINS',2)));
  const providerUsd=minutes*(transcriptionUsdPerMin+translationUsdPerMin);
  const variableCoins=coinsFromUsd(providerUsd,{min:1});
  return {minutes,providerUsd,providerVnd:providerVnd(providerUsd),baseCoins,variableCoins,coins:baseCoins+variableCoins,multiplier:MULTIPLIER()};
}

const DOWNLOAD_QUALITY_COINS=Object.freeze({480:1,720:2,1080:4,2160:8,best:4});
function downloadQuote({quality='best',count=1,aspect='original',watermarkCount=0,resize=false,vietsub=false,durationSeconds=0}={}){
  const q=String(quality||'best');
  const each=DOWNLOAD_QUALITY_COINS[q]??4;
  const n=clamp(Math.floor(Number(count)||1),1,50);
  let coins=each*n;
  if(aspect&&String(aspect)!=='original')coins+=2*n;
  if(resize)coins+=2*n;
  coins+=Math.max(0,Math.floor(Number(watermarkCount)||0))*2;
  let vietsubCoins=0;
  if(vietsub){
    // Link downloads often do not know remote duration before enqueue. Charge a safe minimum;
    // upload/vietsub route uses exact duration pricing.
    const v=vietsubQuote(durationSeconds||180);
    vietsubCoins=Math.max(15,v.coins);
    coins+=vietsubCoins*n;
  }
  return {coins,each,count:n,aspectCoins:aspect&&String(aspect)!=='original'?2*n:0,resizeCoins:resize?2*n:0,watermarkCoins:Math.max(0,Math.floor(Number(watermarkCount)||0))*2,vietsubCoins};
}

const OPENAI_TEXT_RATES=Object.freeze({
  'gpt-6.3-astra':Object.freeze({input:8,output:40}),
  'gpt-6.2-astra':Object.freeze({input:8,output:40}),
  'gpt-6.2-sol':Object.freeze({input:2,output:10}),
  'gpt-6.1-terra':Object.freeze({input:1,output:5}),
  'gpt-6-luna':Object.freeze({input:0.10,output:0.50}),
  'gpt-6.1-sol':Object.freeze({input:2,output:10}),
  'gpt-6-sol':Object.freeze({input:2,output:10}),
  'gpt-5.6-sol':Object.freeze({input:5,output:30}),
  'gpt-5.6':Object.freeze({input:5,output:30}),
  'gpt-5.6-luna':Object.freeze({input:0.20,output:1.20}),
});
function openAiTextQuote({promptChars=0,estimatedInputTokens=0,model='gpt-6.2-sol',expectedOutputTokens}={}){
  const key=OPENAI_TEXT_RATES[model]?model:(String(model).includes('luna')?'gpt-6-luna':'gpt-6.2-sol');
  const rate=OPENAI_TEXT_RATES[key];
  const inputTokens=Math.max(1,Math.ceil((Number(promptChars)||0)/4),Math.ceil(Number(estimatedInputTokens)||0));
  const outputTokens=Math.max(300,Math.min(30000,Number.isFinite(Number(expectedOutputTokens))?Number(expectedOutputTokens):Math.ceil(inputTokens*0.55)));
  const usd=(inputTokens*rate.input+outputTokens*rate.output)/1_000_000;
  return {provider:'openai',model:key,inputTokens,outputTokens,providerUsd:usd,providerVnd:providerVnd(usd),coins:coinsFromUsd(usd,{min:3}),multiplier:MULTIPLIER()};
}

const CLAUDE_TEXT_RATES=Object.freeze({
  'claude-sonnet-4-6':Object.freeze({input:3,output:15,cacheRead:0.3,cacheWrite:3.75}),
  'claude-sonnet-5-5':Object.freeze({input:2,output:10,cacheRead:0.1,cacheWrite:2.5}),
  'claude-sonnet-5':Object.freeze({input:2,output:10,cacheRead:0.1,cacheWrite:2.5}),
  'claude-haiku-5-5':Object.freeze({input:0.1,output:0.5,cacheRead:0.01,cacheWrite:0.125}),
  'claude-haiku-4-5-20251001':Object.freeze({input:1,output:5,cacheRead:0.1,cacheWrite:1.25}),
});
function claudeTextQuote({promptChars=0,model='claude-sonnet-5-5',expectedOutputTokens=1800}={}){
  const name=String(model||'claude-sonnet-5-5');
  const key=CLAUDE_TEXT_RATES[name]?name:(name.includes('haiku')?'claude-haiku-5-5':'claude-sonnet-5-5');
  const rate=CLAUDE_TEXT_RATES[key];
  const inputTokens=Math.max(1,Math.ceil((Number(promptChars)||0)/3.5));
  const outputTokens=Math.max(1,Math.ceil(Number(expectedOutputTokens)||1));
  const usd=(inputTokens*rate.input+outputTokens*rate.output)/1_000_000;
  return {provider:'claude',model:name,inputTokens,outputTokens,providerUsd:usd,providerVnd:providerVnd(usd),coins:coinsFromUsd(usd,{min:3}),multiplier:MULTIPLIER()};
}
function claudeTextUsageQuote({model='claude-sonnet-5-5',usage={}}={}){
  const name=String(model||'claude-sonnet-5-5');
  const key=CLAUDE_TEXT_RATES[name]?name:(name.includes('haiku')?'claude-haiku-5-5':'claude-sonnet-5-5');
  const rate=CLAUDE_TEXT_RATES[key];
  const inputTokens=Math.max(0,Number(usage.input_tokens)||0);
  const outputTokens=Math.max(0,Number(usage.output_tokens)||0);
  const cacheRead=Math.max(0,Number(usage.cache_read_input_tokens)||0);
  const cacheWrite=Math.max(0,Number(usage.cache_creation_input_tokens)||0);
  const usd=(inputTokens*rate.input+outputTokens*rate.output+cacheRead*(rate.cacheRead??rate.input)+cacheWrite*(rate.cacheWrite??rate.input))/1_000_000;
  return {provider:'claude',model:name,inputTokens,outputTokens,providerUsd:usd,providerVnd:providerVnd(usd),coins:usd?coinsFromUsd(usd,{min:3}):0,multiplier:MULTIPLIER()};
}
function openAiTextUsageQuote({model='gpt-6.2-sol',usage={}}={}){
  const key=OPENAI_TEXT_RATES[model]?model:(String(model).includes('luna')?'gpt-6-luna':'gpt-6.2-sol');
  const rate=OPENAI_TEXT_RATES[key];
  const inputTokens=Math.max(0,Number(usage.input_tokens)||0);
  const outputTokens=Math.max(0,Number(usage.output_tokens)||0);
  const usd=(inputTokens*rate.input+outputTokens*rate.output)/1_000_000;
  return {provider:'openai',model:key,inputTokens,outputTokens,providerUsd:usd,providerVnd:providerVnd(usd),coins:usd?coinsFromUsd(usd,{min:3}):0,multiplier:MULTIPLIER()};
}

function aiJobQuote({capability,model,prompt='',quality,ratio,size}={}){
  const cap=String(capability||'video');
  if(cap==='image')return openAiImageQuote({quality,ratio,size});
  if(cap==='audio')return openAiTtsQuote(String(prompt||'').length);
  if(cap==='text')return openAiTextQuote({promptChars:String(prompt||'').length,model:model||String(process.env.OPENAI_TEXT_MODEL||'gpt-5.6-sol')});
  return {provider:'local',model:model||null,providerUsd:0,providerVnd:0,coins:10,multiplier:MULTIPLIER()};
}

function referenceAiQuote({frames=1,model}={}){
  const count=Math.max(1,Math.min(18,Math.floor(Number(frames)||1)));
  const base=Math.max(1,Math.min(1000,Math.ceil(numEnv('QTB_REFERENCE_AI_BASE_COINS',8))));
  const perFrame=Math.max(1,Math.min(100,Math.ceil(numEnv('QTB_REFERENCE_AI_SCENE_COINS',2))));
  return {coins:base+perFrame*count,frames:count,model:String(model||process.env.QTB_REFERENCE_AI_MODEL||process.env.OPENAI_TEXT_MODEL||'gpt-5.6'),pricingVersion:'reference-ai-1',includes:['scene-explanation','adapted-storyboard']};
}

function publicCatalog(){
  const imagePortrait=['low','medium','high'].map(quality=>openAiImageQuote({quality,ratio:'9:16'}));
  return {
    version:'2026-09-25',currency:'VND',coinVnd:COIN_VND(),usdVndRate:USD_VND_RATE(),costMultiplier:MULTIPLIER(),
    services:{
      image:{label:'Ảnh AI · GPT Image 2',defaultQuality:'medium',portrait:imagePortrait.map(x=>({quality:x.quality,coins:x.coins,providerUsd:x.providerUsd,size:x.size}))},
      ttsEleven:{label:'Giọng đọc AI · ElevenLabs',unit:'1.000 ký tự',coins:elevenTtsQuote(1000).coins,providerUsd:elevenTtsQuote(1000).providerUsd},
      tts:{label:'Giọng đọc AI · OpenAI',unit:'1.000 ký tự',coins:openAiTtsQuote(1000).coins,providerUsd:openAiTtsQuote(1000).providerUsd},
      vietsub:{label:'Vietsub AI',formula:`${Math.max(0,Math.ceil(numEnv('VIETSUB_BASE_COINS',2)))} Coin cơ bản + khoảng ${vietsubQuote(60).variableCoins} Coin/phút`,example1m:vietsubQuote(60).coins},
      download:{label:'Tải/xử lý video',qualityCoins:{...DOWNLOAD_QUALITY_COINS},aspectExtra:2,resizeExtra:2,watermarkEach:2,vietsubMinimum:15},
      localRender:{label:'Xuất video trên máy chủ',unit:'mỗi lượt + phút xuất',...localRenderQuote(60)},
      transcription:{label:'Nhận dạng lời nói',unit:'phút video',...transcriptionQuote(60)},
      aiVideo:{label:'AI B-roll / video tạo sinh',formula:'Giá Runway dry-run thực tế × tỷ giá × hệ số dịch vụ',multiplier:Math.max(1,numEnv('QTB_AI_COST_MULTIPLIER',MULTIPLIER()))},
    }
  };
}

module.exports={referenceAiQuote,USD_VND_RATE,COIN_VND,MULTIPLIER,coinsFromUsd,providerVnd,OPENAI_IMAGE_USD,imageSizeForRatio,openAiImageQuote,openAiTtsQuote,elevenTtsQuote,localRenderQuote,transcriptionQuote,vietsubQuote,DOWNLOAD_QUALITY_COINS,downloadQuote,openAiTextQuote,claudeTextQuote,claudeTextUsageQuote,openAiTextUsageQuote,aiJobQuote,publicCatalog};
