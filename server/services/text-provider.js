'use strict';
const openai=require('./openai-core');
const choice=()=>String(process.env.QTB_TEXT_PROVIDER||'claude').trim().toLowerCase();
const claudeKey=()=>String(process.env.ANTHROPIC_API_KEY||'').trim();
const isClaudeConfigured=()=>Boolean(claudeKey());
function isConfigured(){return choice()==='claude'?isClaudeConfigured():choice()==='openai'&&openai.isConfigured()}
function label(){return choice()==='claude'?'Claude':'OpenAI'}
function validate(v,s){if(!s||typeof s!=='object')return true;if(s.anyOf)return s.anyOf.some(x=>validate(v,x));if(s.enum&&!s.enum.includes(v))return false;const types=Array.isArray(s.type)?s.type:[s.type];if(s.type&&!types.some(t=>t==='null'?v===null:t==='array'?Array.isArray(v):t==='object'?!!v&&typeof v==='object'&&!Array.isArray(v):t==='integer'?Number.isInteger(v):t==='number'?typeof v==='number'&&Number.isFinite(v):typeof v===t))return false;if(Array.isArray(v)){if(s.minItems!=null&&v.length<s.minItems||s.maxItems!=null&&v.length>s.maxItems)return false;return v.every(x=>validate(x,s.items))}if(v&&typeof v==='object'){if((s.required||[]).some(k=>!Object.prototype.hasOwnProperty.call(v,k)))return false;if(s.additionalProperties===false&&Object.keys(v).some(k=>!(k in (s.properties||{}))))return false;return Object.entries(v).every(([k,x])=>!s.properties?.[k]||validate(x,s.properties[k]))}if(typeof v==='string'&&s.maxLength!=null&&v.length>s.maxLength)return false;if(typeof v==='number'&&((s.minimum!=null&&v<s.minimum)||(s.maximum!=null&&v>s.maximum)))return false;return true}
async function responsesJson(opts){
 if(choice()==='openai')return openai.responsesJson(opts);
 if(choice()!=='claude')throw Error('QTB_TEXT_PROVIDER phải là claude hoặc openai.');
 return claudeResponsesJson(opts);
}
async function claudeResponsesJson(opts,model=process.env.ANTHROPIC_MODEL||'claude-sonnet-4-6'){
 const key=claudeKey();if(!key)throw Error('Chưa cấu hình ANTHROPIC_API_KEY trên máy chủ.');
 const content=[{type:'text',text:String(opts.prompt||'')}];
 for(const image of (opts.images||[])){const m=String(image).match(/^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/=]+)$/i);if(!m)throw Error('Claude chỉ nhận ảnh JPEG, PNG, WebP hoặc GIF được tải lên.');content.push({type:'image',source:{type:'base64',media_type:'image/'+m[1].toLowerCase(),data:m[2]}})}
 const schema=opts.schema?JSON.stringify(opts.schema):'';
 const body={model:String(model),max_tokens:Math.min(12000,Math.max(256,Number(opts.maxOutputTokens)||4096)),system:String(opts.system||'Bạn là trợ lý nội dung của QTB.AI.')+(schema?'\nChỉ trả về JSON hợp lệ theo schema; không dùng markdown, không giải thích. Schema: '+schema:''),messages:[{role:'user',content:opts.images?.length?content:String(opts.prompt||'')}]};
 let res;try{res=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01'},body:JSON.stringify(body),signal:opts.signal||AbortSignal.timeout(120000)});}catch(e){throw Error('Không kết nối được Claude API.');}
 let d;try{d=await res.json()}catch(_){throw Error('Claude trả về dữ liệu không hợp lệ.')};if(!res.ok)throw Error(`Claude API lỗi ${res.status}; hãy kiểm tra API key, model và hạn mức.`);
 if(d.stop_reason==='max_tokens'||d.stop_reason==='refusal')throw Error('Claude chưa hoàn tất hoặc từ chối yêu cầu.');
 const text=(d.content||[]).filter(x=>x.type==='text').map(x=>x.text||'').join('\n').trim();if(!text)throw Error('Claude không trả về nội dung.');
 if(!opts.schema)return {text,raw:d};let json;try{json=JSON.parse(text)}catch(_){throw Error('Claude trả về JSON không hợp lệ; vui lòng thử lại.')};if(!validate(json,opts.schema))throw Error('Kết quả Claude không đúng định dạng yêu cầu; vui lòng thử lại.');return {text,json,raw:d};
}
module.exports={isConfigured,isClaudeConfigured,label,responsesJson,claudeResponsesJson,validate};
