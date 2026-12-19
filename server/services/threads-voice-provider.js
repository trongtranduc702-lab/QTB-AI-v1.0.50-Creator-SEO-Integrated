'use strict';
const catalog=require('../../public/data/elevenlabs-voices.json');
const ids=new Set(catalog.voices.map(v=>v.voice_id));
const openai=require('./openai-core');
const {VOICE_MAP}=require('./tts');
function valid(value){const v=String(value||'');return Object.hasOwn(VOICE_MAP,v)||(v.startsWith('eleven:')&&ids.has(v.slice(7)))}
function isEleven(value){return String(value).startsWith('eleven:')}
function requireProviders(voices,openaiProvider=openai){if(voices.some(isEleven)&&!String(process.env.ELEVENLABS_API_KEY||'').trim())throw Error('Chưa cấu hình ELEVENLABS_API_KEY trên máy chủ.');if(voices.some(v=>!isEleven(v))&&!openaiProvider.isConfigured())throw Error('Chưa cấu hình OPENAI_API_KEY cho giọng OpenAI.');}
function model(){return String(process.env.ELEVENLABS_TTS_MODEL||'eleven_multilingual_v2').trim()}
async function synthesize({voice,text,signal,withTiming=false,openaiProvider=openai,fetchImpl=fetch}){
 if(!valid(voice))throw Error('Giọng đọc không hợp lệ.');
 if(!isEleven(voice)){if(!openaiProvider.isConfigured())throw Error('Chưa cấu hình OPENAI_API_KEY cho giọng OpenAI.');const preset=VOICE_MAP[voice];return openaiProvider.synthesizeSpeech({text,voice:preset.voice,instructions:preset.instructions+' Chỉ đọc văn bản đã cung cấp.',format:'mp3',signal})}
 const key=String(process.env.ELEVENLABS_API_KEY||'').trim();if(!key)throw Error('Chưa cấu hình ELEVENLABS_API_KEY trên máy chủ.');
 const controller=new AbortController(),abort=()=>controller.abort();if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,180000);timer.unref?.();
 try{
  const endpoint='https://api.elevenlabs.io/v1/text-to-speech/'+encodeURIComponent(voice.slice(7));
  const route=withTiming?'/with-timestamps':'';
  const response=await fetchImpl(endpoint+route+'?output_format=mp3_44100_128',{
   method:'POST',headers:{'xi-api-key':key,'Content-Type':'application/json','Accept':withTiming?'application/json':'audio/mpeg'},
   body:JSON.stringify({text,model_id:model()}),signal:controller.signal,
  });
  if(!response.ok)throw Error(`ElevenLabs không tạo được giọng (HTTP ${response.status}). Kiểm tra quyền giọng, API key và hạn mức.`);
  const maxAudioBytes=10*1024*1024;
  const limit=withTiming?16*1024*1024:maxAudioBytes;
  if(Number(response.headers.get('content-length')||0)>limit)throw Error('Tệp giọng vượt quá giới hạn.');
  const buffer=Buffer.from(await response.arrayBuffer());
  if(!buffer.length||buffer.length>limit)throw Error('Tệp giọng đọc không hợp lệ.');
  if(!withTiming)return buffer;
  let payload;
  try{payload=JSON.parse(buffer.toString('utf8'))}catch{throw Error('ElevenLabs trả dữ liệu mốc lời đọc không hợp lệ.');}
  const audio=Buffer.from(typeof payload?.audio_base64==='string'?payload.audio_base64:'','base64');
  if(!audio.length||audio.length>maxAudioBytes)throw Error('Tệp giọng đọc không hợp lệ.');
  return {audio,alignment:payload.alignment};
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
}
module.exports={valid,isEleven,model,synthesize,requireProviders};
