'use strict';
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),pub=path.join(root,'public');
const failures=[];
const pages=fs.readdirSync(pub).filter(x=>x.endsWith('.html')).sort();
const intentionallyUnbranded=new Set(['enhance.html','threads.html']);
for(const page of pages){
 const html=fs.readFileSync(path.join(pub,page),'utf8');
 if(page==='admin.html'){
  for(const token of ['/css/qtb-admin-v118.css','/js/admin.js','class="sidebar-brand" href="/"','/images/qtb-logo.svg'])if(!html.includes(token))failures.push(`${page}: thiếu nhận diện/điều hướng admin ${token}`);
 }else{
  if(!html.includes('qtb-brand-nav-clean-v110.css')) failures.push(`${page}: thiếu brand layer 1.1.x`);
  if(!html.includes('qtb-brand-nav-clean-v110.js')) failures.push(`${page}: thiếu home/brand navigation`);
 }
 if(!html.includes('QTB.AI') && !intentionallyUnbranded.has(page)) failures.push(`${page}: thiếu tên QTB.AI`);
 if(/QTB AI/.test(html)) failures.push(`${page}: còn cách viết QTB AI không chuẩn`);
}
for(const asset of ['images/qtb-logo.png','images/qtb-monogram-selected.png','images/qtb-wordmark-selected.png','images/platforms/tiktok.svg','images/platforms/youtube.svg','images/platforms/instagram.svg','images/platforms/facebook.svg']){
 if(!fs.existsSync(path.join(pub,asset))) failures.push(`Thiếu asset: ${asset}`);
}
const css=fs.readFileSync(path.join(pub,'css','qtb-brand-nav-clean-v110.css'),'utf8');
const js=fs.readFileSync(path.join(pub,'js','qtb-brand-nav-clean-v110.js'),'utf8');
for(const t of ['qtb-monogram-selected.png','qtb-wordmark-selected.png','qtb-global-home-link','qtb-home-fab']) if(!css.includes(t)) failures.push(`Brand CSS thiếu ${t}`);
for(const t of ['Trang chủ','qtb:brand-nav-ready','header nav']) if(!js.includes(t)) failures.push(`Brand JS thiếu ${t}`);
const qubiJs=fs.readFileSync(path.join(pub,'js','qtb-qubi.js'),'utf8');
const qubiCss=fs.readFileSync(path.join(pub,'css','qtb-qubi.css'),'utf8');
for(const t of ['qubi-brand-fallback','qtb-logo.png','Hiện lại Qubi']) if(!qubiJs.includes(t)) failures.push(`Qubi JS thiếu brand fallback ${t}`);
for(const t of ['.qubi-brand-fallback','[data-qubi].is-hidden']) if(!qubiCss.includes(t)) failures.push(`Qubi CSS thiếu hidden-brand ${t}`);
if(failures.length){console.error('❌ Brand/navigation lỗi:\n- '+failures.join('\n- '));process.exit(1)}
console.log(`✅ QTB.AI brand/navigation OK · ${pages.length} trang gốc có Home navigation · admin dùng nhận diện riêng; Enhance và Threads City bỏ nhãn thương hiệu theo thiết kế.`);
