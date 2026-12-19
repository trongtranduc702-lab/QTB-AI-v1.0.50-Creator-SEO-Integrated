'use strict';
const fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'..'), PUB=path.join(ROOT,'public');
function walk(d){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)])}
const html=walk(PUB).filter(f=>f.endsWith('.html'));
const customLayouts=require('./ui-layout-contracts');
const errors=[];
const forbidden=['Public Beta','v10.00 Campaign Workflow','Team Review · v10.00','Marketplace v8','v8 Public Release','v4.10 AI SCENE DIRECTOR'];
for(const f of html){
 const s=fs.readFileSync(f,'utf8');
 const rel=path.relative(PUB,f).replace(/\\/g,'/'),custom=customLayouts[rel],canvas=rel.startsWith('effects/');
 if(custom){for(const token of custom)if(!s.includes(token))errors.push(`${path.relative(ROOT,f)} thiếu tài nguyên giao diện riêng ${token}`)}
 else if(!canvas){
  if(!s.includes('qtb-final-polish-v106.css'))errors.push(`${path.relative(ROOT,f)} thiếu Final Polish CSS`);
  if(!s.includes('qtb-final-polish-v106.js'))errors.push(`${path.relative(ROOT,f)} thiếu Final Polish JS`);
 }
 const visible=s.replace(/<script[\s\S]*?<\/script>/gi,'').replace(/<style[\s\S]*?<\/style>/gi,'');
 for(const x of forbidden)if(visible.includes(x))errors.push(`${path.relative(ROOT,f)} còn nhãn legacy: ${x}`);
}
const css=fs.readFileSync(path.join(PUB,'css','qtb-final-polish-v106.css'),'utf8');
const js=fs.readFileSync(path.join(PUB,'js','qtb-final-polish-v106.js'),'utf8');
for(const token of ['focus-visible','aria-busy','@media(max-width:760px)','prefers-reduced-motion'])if(!css.includes(token))errors.push(`CSS thiếu ${token}`);
for(const token of ['aria-current','aria-live','noopener','MutationObserver','qtb:final-polish-ready'])if(!js.includes(token))errors.push(`JS thiếu ${token}`);
const viet=fs.readFileSync(path.join(PUB,'vietsub.html'),'utf8');if(!/id=["']flipToggle["'][^>]*aria-label=|aria-label=["'][^"']+["'][^>]*id=["']flipToggle["']/.test(viet))errors.push('flipToggle chưa có accessible name');
if(errors.length){console.error('❌ Final polish lỗi:\n - '+errors.join('\n - '));process.exit(1)}
console.log(`✅ Final polish 1.0.6 OK · ${html.length} HTML · UI legacy labels removed · accessibility layer active.`);
