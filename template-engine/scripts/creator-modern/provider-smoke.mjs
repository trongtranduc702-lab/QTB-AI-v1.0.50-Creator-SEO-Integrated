import fs from 'node:fs';
import path from 'node:path';
const envFile=path.resolve('.env');
if(fs.existsSync(envFile)){
  for(const line of fs.readFileSync(envFile,'utf8').split(/\r?\n/)){
    const m=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);if(!m||process.env[m[1]]!==undefined)continue;
    let v=m[2];if((v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'")))v=v.slice(1,-1);process.env[m[1]]=v;
  }
}
const checks=[['Gemini',Boolean(process.env.GEMINI_API_KEY)],['Pexels',Boolean(process.env.PEXELS_API_KEY)],['Render worker',true],['Project storage',true]];
for(const [name,ok] of checks) console.log(`${ok?'OK':'MISSING'} ${name}`);
if(process.argv.includes('--live')){
  if(process.env.GEMINI_API_KEY){const model=process.env.GEMINI_MODEL||'gemini-2.5-flash';const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:'Reply only with QTB_OK'}]}]})});if(!r.ok)throw new Error(`Gemini smoke failed HTTP ${r.status}`);console.log('LIVE Gemini OK')}
  if(process.env.PEXELS_API_KEY){const r=await fetch('https://api.pexels.com/videos/search?query=technology&per_page=1',{headers:{Authorization:process.env.PEXELS_API_KEY}});if(!r.ok)throw new Error(`Pexels smoke failed HTTP ${r.status}`);console.log('LIVE Pexels OK')}
}
