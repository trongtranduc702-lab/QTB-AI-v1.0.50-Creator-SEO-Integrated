#!/usr/bin/env node
'use strict';
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),pub=path.join(root,'public');
const errors=[],info=[];
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
const html=walk(pub).filter(f=>f.endsWith('.html'));
const appHtml=html.filter(f=>!path.relative(pub,f).replace(/\\/g,'/').startsWith('effects/'));
// These pages own their layout; verify their actual assets instead of injecting
// the legacy layout layer (which changes the admin/editor interfaces).
const customLayouts=require('./ui-layout-contracts');
for(const file of html){
  const rel=path.relative(root,file).replace(/\\/g,'/'),s=fs.readFileSync(file,'utf8');
  if(!/<meta[^>]+name=["']viewport["']/i.test(s)) errors.push(`${rel}: thiếu viewport`);
  const body=(s.match(/<body\b([^>]*)>/i)||[])[1]||'';
  const isEffect=path.relative(pub,file).replace(/\\/g,'/').startsWith('effects/');
  const custom=customLayouts[path.relative(pub,file).replace(/\\/g,'/')];
  if(!isEffect&&!custom&&!/\bqtb-consistent\b/.test(body)) errors.push(`${rel}: body thiếu qtb-consistent`);
  if(!isEffect&&!/\bdata-qtb-page=/.test(body)) errors.push(`${rel}: body thiếu data-qtb-page`);
  for(const token of custom||['/css/qtb-declutter-v104.css','qtb-final-polish-v106.css','qtb-final-polish-v106.js']) if(!s.includes(token)) errors.push(`${rel}: thiếu ${token}`);
}
const publicText=walk(pub).filter(f=>/\.(?:html|js)$/i.test(f)).map(f=>fs.readFileSync(f,'utf8')).join('\n');
const serverText=walk(path.join(root,'server')).filter(f=>f.endsWith('.js')).map(f=>fs.readFileSync(f,'utf8')).join('\n');
const api=[...new Set([...publicText.matchAll(/["'](\/api\/[A-Za-z0-9_./:-]+)/g)].map(m=>m[1]))];
for(const ep of api){
  if(serverText.includes(ep)) continue;
  const parts=ep.replace(/^\/api\//,'').split('/');let found=false;
  for(let i=0;i<parts.length;i++){const tail='/'+parts.slice(i).join('/');if(serverText.includes(tail)){found=true;break;}}
  if(!found) errors.push(`frontend API không tìm thấy route tương ứng: ${ep}`);
}
for(const f of ['Dockerfile','docker-compose.yml','.env.production.example','PRODUCTION-START-HERE.md','server/index.js','public/video60.html','public/vietsub.html']) if(!fs.existsSync(path.join(root,f)))errors.push(`thiếu file production: ${f}`);
const legacy=fs.readdirSync(path.join(root,'scripts')).filter(n=>/^(?:check|test)-platform-v\d+\.js$/.test(n));
if(legacy.length) errors.push(`còn checker platform lịch sử: ${legacy.join(', ')}`);
info.push(`${appHtml.length} trang ứng dụng dùng cùng lớp nền/layout`);info.push(`${html.length-appHtml.length} canvas hiệu ứng được tách khỏi app chrome`);info.push(`${api.length} API literal frontend có route server tương ứng`);
if(errors.length){console.error('❌ Predeploy audit lỗi:\n - '+errors.join('\n - '));process.exit(1)}
console.log('✅ Predeploy current PASS · '+info.join(' · '));
