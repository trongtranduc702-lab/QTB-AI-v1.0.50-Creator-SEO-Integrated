/**
 * QTB.AI — OpenAI-only AI registry.
 * Các tác vụ không cần AI (download, FFmpeg, crop, blur, render) vẫn chạy local.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { OUTPUTS_DIR } = require('../storage');
const openaiCore = require('./openai-core');
const pricing = require('./service-pricing');

const env = (k) => String(process.env[k] || '').trim();
function ensureOutputsDir(){ fs.mkdirSync(OUTPUTS_DIR,{recursive:true}); }
function randName(ext){ return 'out_'+crypto.randomBytes(8).toString('hex')+'.'+String(ext||'bin').replace(/^\./,''); }
function saveBuffer(buf,ext){ ensureOutputsDir(); const n=randName(ext); fs.writeFileSync(path.join(OUTPUTS_DIR,n),Buffer.from(buf)); return '/outputs/'+n; }
function saveBase64(b64,ext){ return saveBuffer(Buffer.from(String(b64||''),'base64'),ext); }
function saveDataUri(uri){
  const m=String(uri||'').match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if(!m) return null;
  const ext=/png/i.test(m[1])?'png':/webp/i.test(m[1])?'webp':'jpg';
  const buf=Buffer.from(m[2],'base64');
  if(!buf.length||buf.length>12*1024*1024) return null;
  return saveBuffer(buf,ext);
}

async function openaiText(prompt){
  const key=env('OPENAI_API_KEY');
  if(!key) throw new Error('Chưa cấu hình OPENAI_API_KEY.');
  const r=await fetch('https://api.openai.com/v1/responses',{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    body:JSON.stringify({model:env('OPENAI_TEXT_MODEL')||'gpt-5.6',input:String(prompt||'')})
  });
  const d=await r.json(); if(!r.ok) throw new Error(d?.error?.message||'OpenAI lỗi HTTP '+r.status);
  let text=String(d.output_text||'').trim();
  if(!text&&Array.isArray(d.output)) text=d.output.flatMap(x=>x.content||[]).map(x=>x.text||'').filter(Boolean).join('\n');
  return text;
}

async function openaiImage(prompt,images=[],options={}){
  const key=env('OPENAI_API_KEY');
  if(!key) throw new Error('Chưa cấu hình OPENAI_API_KEY.');
  const content=[{type:'input_text',text:String(prompt||'Tạo một hình ảnh chất lượng cao.')}];
  for(const img of images||[]){ if(/^data:image\//i.test(img)||/^https?:\/\//i.test(img)) content.push({type:'input_image',image_url:img}); }
  const r=await fetch('https://api.openai.com/v1/responses',{
    method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
    body:JSON.stringify({model:env('OPENAI_TEXT_MODEL')||'gpt-5.6',input:[{role:'user',content}],tools:[{type:'image_generation',model:'gpt-image-2',quality:['low','medium','high'].includes(String(options.quality))?String(options.quality):'medium',size:pricing.imageSizeForRatio(options.ratio||'9:16')}]})
  });
  const d=await r.json(); if(!r.ok) throw new Error(d?.error?.message||'OpenAI image lỗi HTTP '+r.status);
  const call=(d.output||[]).find(x=>x&&x.type==='image_generation_call'&&x.result);
  if(!call?.result) throw new Error('OpenAI không trả về ảnh.');
  return saveBase64(call.result,'png');
}

const PROVIDERS={
  openai:{
    id:'openai',label:'OpenAI',website:'https://platform.openai.com',envKey:'OPENAI_API_KEY',mode:'sync',
    capabilities:{
      text:{models:[{id:'gpt-5.6',label:'GPT-5.6',coin:pricing.openAiTextQuote({promptChars:1000,model:'gpt-5.6'}).coins,pricing:'dynamic'}]},
      image:{models:[{id:'gpt-image-2',label:'GPT Image 2',coin:pricing.openAiImageQuote({quality:'medium',ratio:'9:16'}).coins,pricing:'dynamic'}]},
      audio:{models:[{id:'gpt-4o-mini-tts',label:'GPT-4o mini TTS',coin:pricing.openAiTtsQuote(1000).coins,pricing:'dynamic'}]},
    },
    async run({capability,params}){
      if(capability==='text') return {status:'done',text:await openaiText(params?.prompt||'')};
      if(capability==='image') return {status:'done',outputUrl:await openaiImage(params?.prompt||'',params?.images||[],{quality:params?.quality,ratio:params?.ratio,size:params?.size})};
      if(capability==='audio'){
        const buf=await openaiCore.synthesizeSpeech({text:params?.prompt||'',voice:params?.voice||'coral',instructions:params?.instructions||'',format:'mp3'});
        return {status:'done',outputUrl:saveBuffer(buf,'mp3')};
      }
      throw new Error('Tác vụ này không dùng OpenAI provider.');
    }
  }
};

function isConfigured(provider){ return !!(provider&&env(provider.envKey)); }
function getProvider(id){ return PROVIDERS[id]||null; }
function getApiKey(provider){ return provider?env(provider.envKey):''; }
function listProviders(includeUnconfigured=false){
  return Object.values(PROVIDERS).filter(p=>includeUnconfigured||isConfigured(p)).map(p=>({
    id:p.id,label:p.label,website:p.website,configured:isConfigured(p),mode:p.mode,
    capabilities:Object.fromEntries(Object.entries(p.capabilities).map(([k,v])=>[k,v.models]))
  }));
}
function listForCapability(capability,includeUnconfigured=false){
  const out=[]; for(const p of Object.values(PROVIDERS)){
    if(!p.capabilities[capability]) continue; if(!includeUnconfigured&&!isConfigured(p)) continue;
    out.push({provider:p.id,providerLabel:p.label,configured:isConfigured(p),mode:p.mode,models:p.capabilities[capability].models});
  } return out;
}
function hasRealProvider(capability){ return listForCapability(capability,false).length>0; }
function modelCoin(providerId,capability,modelId){
  const p=PROVIDERS[providerId]; const m=p?.capabilities?.[capability]?.models?.find(x=>x.id===modelId); return m?Number(m.coin||0):null;
}
module.exports={PROVIDERS,isConfigured,getProvider,getApiKey,listProviders,listForCapability,hasRealProvider,modelCoin,saveDataUri};
