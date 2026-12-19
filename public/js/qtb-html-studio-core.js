(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.HTMLStudio=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const MAX_DURATION=180;
const themes={qtb:['#090b10','#a78bfa','#f6f5fb'],editorial:['#f2eee6','#d85c3b','#191a1b'],electric:['#061615','#00d992','#effff9'],warm:['#1c100e','#ff9c5b','#fff5eb']};
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function validate(input){
 if(!input||!Array.isArray(input.scenes)||!input.scenes.length||input.scenes.length>10)throw Error('Dự án cần từ 1 đến 10 cảnh.');
 const ratio=['9:16','16:9','1:1'].includes(input.ratio)?input.ratio:'9:16';
 let bytes=0;
 const scenes=input.scenes.map(s=>{
  if(!s||typeof s!=='object')throw Error('Cảnh không hợp lệ.');
  const duration=Number(s.duration);if(!Number.isFinite(duration)||duration<2||duration>MAX_DURATION)throw Error('Mỗi cảnh cần từ 2 giây đến 3 phút.');
  const image=String(s.image||'');bytes+=image.length;
  if(image&&(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)||image.length>2200000))throw Error('Ảnh cần là JPG, PNG hoặc WebP, tối đa 2 MB sau xử lý.');
  const color=(v,d)=>/^#[a-f0-9]{6}$/i.test(v)?v:d;
  const voice=String(s.voice||'');
  if(voice&&!/^eleven:[a-zA-Z0-9]{10,40}$/.test(voice))throw Error('Giọng ElevenLabs không hợp lệ.');
  return {voice,narration:String(s.narration||'').slice(0,300),title:String(s.title||'').slice(0,90),copy:String(s.copy||'').slice(0,300),duration:Math.round(duration*10)/10,image,
   background:color(s.background,'#090b10'),accent:color(s.accent,'#a78bfa'),ink:color(s.ink,'#f6f5fb'),
   layout:['title','split','quote'].includes(s.layout)?s.layout:'title',animation:['fade','slide','zoom','none'].includes(s.animation)?s.animation:'fade'};
 });
 if(bytes>12000000)throw Error('Tổng ảnh quá lớn. Hãy giảm số ảnh.');
 const duration=Number(scenes.reduce((a,s)=>a+s.duration,0).toFixed(1));if(duration>MAX_DURATION)throw Error('Tổng thời lượng tối đa 3 phút.');
 return {version:1,ratio,motion:input.motion!==false,scenes,duration};
}
function retime(input,target){
 const project=validate(input);
 if(![120,180].includes(target))throw Error('Chọn thời lượng 2 hoặc 3 phút.');
 const available=target*10-project.scenes.length*20;
 let elapsed=0,previous=0;
 const scenes=project.scenes.map((scene,index)=>{
  elapsed+=scene.duration;
  const boundary=index===project.scenes.length-1?available:Math.round(available*elapsed/project.duration);
  const duration=(20+boundary-previous)/10;
  previous=boundary;
  return {...scene,duration};
 });
 return validate({...project,scenes});
}
function dimensions(ratio){return ratio==='16:9'?[1280,720]:ratio==='1:1'?[720,720]:[720,1280]}
function html(input,managed=false){
 const p=validate(input),[w,h]=dimensions(p.ratio);
 const slides=p.scenes.map((s,i)=>`<section class="scene ${s.layout}" style="background:${s.background};color:${s.ink};--accent:${s.accent}" data-index="${i}">${s.image?`<div class="picture"><img src="${s.image}" alt=""></div>`:''}<div class="words">${s.layout==='quote'?'<div class="quote-mark">“</div>':''}<h1>${esc(s.title)}</h1><div class="line"></div><p>${esc(s.copy)}</p></div></section>`).join('');
 return `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Video Studio</title><style>
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#08090b}body{display:grid;place-items:center;font-family:Arial,sans-serif}#stage{position:relative;width:${w}px;height:${h}px;flex:none;overflow:hidden;transform-origin:center}.scene{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;gap:40px;padding:${p.ratio==='16:9'?65:65}px;overflow:hidden;visibility:hidden}.words{position:relative;min-width:0;flex:none}h1{margin:0;font-size:${p.ratio==='16:9'?70:64}px;line-height:1.12;letter-spacing:-2px;overflow-wrap:anywhere;white-space:pre-wrap}p{margin:0;font-size:${p.ratio==='16:9'?30:28}px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}.line{height:5px;width:90px;background:var(--accent);margin:26px 0}.picture{min-height:0;flex:1;display:grid;place-items:center;overflow:hidden;border-radius:18px}.picture img{max-width:100%;max-height:100%;width:100%;height:100%;object-fit:contain}.scene:has(.picture){justify-content:flex-start}.scene:has(.picture) h1{font-size:48px}.scene:has(.picture) p{font-size:25px}.quote-mark{font-size:120px;line-height:.8;color:var(--accent)}.split:has(.picture){flex-direction:${p.ratio==='16:9'?'row':'column'};align-items:stretch}.split:has(.picture) .words{${p.ratio==='16:9'?'width:48%;align-self:center;':''}}.quote .words{border-left:5px solid var(--accent);padding-left:25px}
</style><div id="stage" data-width="${w}" data-height="${h}" data-duration="${p.duration}">${slides}</div><script>
(function(){const scenes=${JSON.stringify(p.scenes.map(s=>({duration:s.duration,animation:s.animation})))},total=${p.duration},managed=${!!managed},motion=${p.motion};const nodes=[...document.querySelectorAll('.scene')],stage=document.getElementById('stage');
function resize(){stage.style.transform='scale('+Math.min(innerWidth/${w},innerHeight/${h})+')';stage.style.position='absolute';stage.style.left=(innerWidth-${w})/2+'px';stage.style.top=(innerHeight-${h})/2+'px'}resize();addEventListener('resize',resize);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
window.__studioSeek=function(time){let t=Math.max(0,Math.min(total-.0001,Number(time)||0)),start=0,stable=null;scenes.forEach((s,i)=>{const el=nodes[i],active=t>=start&&t<start+s.duration;el.style.visibility=active?'visible':'hidden';if(active){const effect=motion&&!reduced.matches?s.animation:'none',entry=Math.min(1,(t-start)/.55),exit=Math.min(1,(start+s.duration-t)/.25),ease=1-Math.pow(1-entry,3);if(effect==='none'||(entry===1&&exit===1))stable=i;el.style.opacity=effect==='none'?1:Math.min(ease,exit);el.style.transform=effect==='slide'?'translateY('+((1-ease)*35)+'px)':effect==='zoom'?'scale('+(1.045-.045*ease)+')':'none'}start+=s.duration});return stable};
window.__studioReady=Promise.all([...document.images].map(img=>img.decode().catch(()=>{throw Error('Ảnh không đọc được.')}))).then(()=>{document.querySelectorAll('.words').forEach(el=>{let n=0;while((el.scrollHeight>${h}*.72||el.scrollWidth>el.clientWidth+1)&&n++<12){el.querySelectorAll('h1,p').forEach(x=>x.style.fontSize=(parseFloat(getComputedStyle(x).fontSize)*.92)+'px')}});window.__studioSeek(0)});
addEventListener('message',e=>{if(e.source===parent&&e.data&&e.data.type==='studio-seek')window.__studioSeek(e.data.time)});
if(!managed){let zero;function tick(now){zero??=now;window.__studioSeek(((now-zero)/1000)%total);requestAnimationFrame(tick)}window.__studioReady.then(()=>requestAnimationFrame(tick))}
})();<\/script></html>`;
}
return {themes,validate,retime,dimensions,html,MAX_DURATION};
});
