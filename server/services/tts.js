/**
 * QTB.AI Text-to-Speech — OpenAI only.
 * OPENAI_API_KEY dùng chung với Vietsub / Video60 / ảnh AI / text AI.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const openai = require('./openai-core');
const pricing = require('./service-pricing');
const { OUTPUTS_DIR: BASE_OUTPUTS_DIR } = require('../storage');

const OUTPUTS_DIR = path.join(BASE_OUTPUTS_DIR, 'tts');
function ensureDir(){ fs.mkdirSync(OUTPUTS_DIR,{recursive:true}); }
function randName(ext){ return crypto.randomBytes(8).toString('hex')+'.'+ext; }

const VOICE_MAP = {
  'vi-female-north': { voice:'marin', instructions:'Nói tiếng Việt tự nhiên, giọng nữ rõ ràng, trung tính, nhịp vừa.' },
  'vi-female-south': { voice:'coral', instructions:'Nói tiếng Việt tự nhiên, giọng nữ ấm, mềm, nhịp vừa.' },
  'vi-girl-sweet':   { voice:'shimmer', instructions:'Nói tiếng Việt với giọng nữ trẻ, tươi sáng, thân thiện.' },
  'vi-asmr':         { voice:'sage', instructions:'Nói tiếng Việt nhẹ, gần mic, êm, không thì thầm quá mức.' },
  'vi-male-north':   { voice:'cedar', instructions:'Nói tiếng Việt tự nhiên, giọng nam rõ, chắc, nhịp vừa.' },
  'vi-male-south':   { voice:'onyx', instructions:'Nói tiếng Việt tự nhiên, giọng nam ấm, thân thiện.' },
  'vi-narrator':     { voice:'verse', instructions:'Nói tiếng Việt kiểu người dẫn chuyện chuyên nghiệp, mạch lạc, có cảm xúc vừa phải.' },
  'en-us-rachel':    { voice:'coral', instructions:'Speak in clear natural American English.' },
  'en-us-bella':     { voice:'marin', instructions:'Speak in warm natural American English.' },
  'en-us-domi':      { voice:'shimmer', instructions:'Speak in energetic natural American English.' },
  'en-us-elli':      { voice:'sage', instructions:'Speak in calm natural American English.' },
  'en-us-ryan':      { voice:'cedar', instructions:'Speak in clear natural American English with a male voice.' },
  'en-us-josh':      { voice:'onyx', instructions:'Speak in natural American English with a warm male voice.' },
  'en-gb-emily':     { voice:'marin', instructions:'Speak in clear natural British English.' },
  'en-gb-harry':     { voice:'cedar', instructions:'Speak in natural British English with a male voice.' },
  'ko-female':       { voice:'marin', instructions:'Speak naturally in Korean with a clear female voice.' },
  'ko-male':         { voice:'cedar', instructions:'Speak naturally in Korean with a clear male voice.' },
  'ja-female':       { voice:'marin', instructions:'Speak naturally in Japanese with a clear female voice.' },
  'zh-female':       { voice:'marin', instructions:'Speak naturally in Mandarin Chinese with a clear female voice.' },
  'zh-male':         { voice:'cedar', instructions:'Speak naturally in Mandarin Chinese with a clear male voice.' },
  'th-female':       { voice:'marin', instructions:'Speak naturally in Thai with a clear female voice.' },
  'ai-robot':        { voice:'echo', instructions:'Speak with a clean futuristic AI assistant tone, still easy to understand.' },
};

function isOpenAIConfigured(){ return openai.isConfigured(); }
function isVoiceConfigured(voice){return String(voice||'').startsWith('eleven:')?!!String(process.env.ELEVENLABS_API_KEY||'').trim():isOpenAIConfigured();}

function applySpeed(inputPath,speed){
  if(!speed||Math.abs(Number(speed)-1)<0.01) return inputPath;
  const clamped=Math.max(0.5,Math.min(2,Number(speed)||1));
  const ext=path.extname(inputPath)||'.mp3';
  const outputPath=inputPath.slice(0,-ext.length)+'_spd'+ext;
  const codec=ext.toLowerCase()==='.wav'?['-c:a','pcm_s16le']:['-c:a','libmp3lame','-b:a','192k'];
  const r=spawnSync(process.env.FFMPEG_PATH||'ffmpeg',['-y','-i',inputPath,'-filter:a',`atempo=${clamped}`,...codec,outputPath],{windowsHide:true,encoding:'utf8'});
  if(r.status===0&&fs.existsSync(outputPath)){try{fs.unlinkSync(inputPath)}catch(_){};return outputPath}
  return inputPath;
}

function applyVolume(inputPath, volume){
  const gain=Math.max(0,Math.min(2,Number(volume)/100||1));
  if(Math.abs(gain-1)<0.01) return inputPath;
  const ext=path.extname(inputPath)||'.mp3';
  const outputPath=inputPath.slice(0,-ext.length)+'_vol'+ext;
  const codec=ext.toLowerCase()==='.wav'?['-c:a','pcm_s16le']:['-c:a','libmp3lame','-b:a','192k'];
  const r=spawnSync(process.env.FFMPEG_PATH||'ffmpeg',['-y','-i',inputPath,'-filter:a',`volume=${gain.toFixed(3)}`,...codec,outputPath],{windowsHide:true,encoding:'utf8'});
  if(r.status===0&&fs.existsSync(outputPath)){try{fs.unlinkSync(inputPath)}catch(_){};return outputPath}
  return inputPath;
}

async function synthesizeSpeech({text,voice,speed=1,volume=100,format='mp3'}){
  ensureDir();
  text=String(text||'').trim();
  if(!text) return {ok:false,error:'Văn bản trống.'};
  if(text.length>5000) return {ok:false,error:'Văn bản quá dài (tối đa 5000 ký tự mỗi lượt).'};
  const eleven=String(voice||'').startsWith('eleven:');
  if(!isVoiceConfigured(voice)) return {ok:false,demo:true,error:eleven?'Chưa cấu hình ELEVENLABS_API_KEY trên máy chủ.':'Chưa cấu hình OPENAI_API_KEY trên máy chủ.'};
  try{
    const preset=VOICE_MAP[voice]||VOICE_MAP['vi-female-north'];
    const ext=format==='wav'?'wav':'mp3';
    let filePath=path.join(OUTPUTS_DIR,randName(eleven?'mp3':ext));
    const audio=eleven?await require('./threads-voice-provider').synthesize({voice,text}):await openai.synthesizeSpeech({text,voice:preset.voice,instructions:preset.instructions,format:ext});
    fs.writeFileSync(filePath,audio);
    filePath=applyVolume(applySpeed(filePath,speed),volume);
    if(eleven&&ext==='wav'){const target=filePath.replace(/\.mp3$/i,'.wav');const r=spawnSync(process.env.FFMPEG_PATH||'ffmpeg',['-y','-i',filePath,'-c:a','pcm_s16le',target],{windowsHide:true,encoding:'utf8'});if(r.status!==0||!fs.existsSync(target)){try{fs.unlinkSync(filePath)}catch(_){};throw Error('Không chuyển được giọng sang WAV.')}try{fs.unlinkSync(filePath)}catch(_){};filePath=target}
    return {ok:true,filePath,publicUrl:'/outputs/tts/'+path.basename(filePath),provider:eleven?'ElevenLabs':'OpenAI',demo:false};
  }catch(err){return {ok:false,error:'Lỗi tạo giọng: '+err.message}}
}

function calcCost(textLength,voice){ return String(voice||'').startsWith('eleven:')?pricing.elevenTtsQuote(textLength).coins:pricing.openAiTtsQuote(textLength).coins; }

module.exports={synthesizeSpeech,calcCost,isOpenAIConfigured,isVoiceConfigured,VOICE_MAP};
