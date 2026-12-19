(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.QTBSmartSceneEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,Number(n)||0));
  const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
  const uid=()=>`sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
  const stop=new Set('va la cua co cho mot nhung voi trong khi tu den ve tren duoc se da dang nay kia thi ma roi nhu rat cac nhieu hon theo tai bang de hoac vi neu khi do'.split(' '));
  const normalize=value=>clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/[^a-z0-9\s]+/g,' ');
  function sentences(text){
    const raw=String(text||'').replace(/\r/g,'\n').trim();
    if(!raw)return [];
    return raw.split(/(?<=[.!?…])\s+|\n+/).map(clean).filter(Boolean);
  }
  function keywords(text,limit=4){
    const counts=new Map();
    normalize(text).split(/\s+/).filter(x=>x.length>=3&&!stop.has(x)&&!/^\d+$/.test(x)).forEach(word=>counts.set(word,(counts.get(word)||0)+1));
    return [...counts.entries()].sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).slice(0,limit).map(x=>x[0]);
  }
  function targetSceneCount(duration,pace='medium',sentenceCount=0){
    const sec=clamp(duration||60,15,180);const paceSec=pace==='fast'?3.6:pace==='slow'?7.2:5.2;
    const base=Math.round(sec/paceSec);const sentenceBias=sentenceCount?Math.round(Math.sqrt(sentenceCount)*1.35):base;
    return Math.max(3,Math.min(14,Math.round(base*.72+sentenceBias*.28)));
  }
  function groupBalanced(parts,count){
    if(!parts.length)return [];
    count=Math.max(1,Math.min(count,parts.length));
    const weights=parts.map(x=>Math.max(1,x.length));const total=weights.reduce((a,b)=>a+b,0);const target=total/count;const groups=[];let current=[],weight=0;
    for(let i=0;i<parts.length;i++){
      const remaining=parts.length-i,groupsLeft=count-groups.length;
      const shouldBreak=current.length&&groups.length<count-1&&weight>=target*.72&&remaining>=groupsLeft;
      if(shouldBreak){groups.push(current);current=[];weight=0}
      current.push(parts[i]);weight+=weights[i];
    }
    if(current.length)groups.push(current);
    while(groups.length>count){const tail=groups.pop();groups[groups.length-1].push(...tail)}
    while(groups.length<count){let idx=groups.findIndex(g=>g.length>1);if(idx<0)break;const g=groups[idx],cut=Math.ceil(g.length/2);groups.splice(idx,1,g.slice(0,cut),g.slice(cut))}
    return groups;
  }
  function headline(text,index,total){
    const t=clean(text).replace(/[.!?…]+$/,'');
    if(index===0)return clean(`HOOK · ${t}`).slice(0,72);
    if(index===total-1)return clean(`KẾT · ${t}`).slice(0,72);
    return t.length<=68?t:`${t.slice(0,65).trim()}…`;
  }
  function layoutFor(text,index,total){
    const n=normalize(text);
    if(index===0)return 'hook';
    if(index===total-1)return 'outro';
    if(/\b\d+[.,]?\d*\b|%|phan tram|ty|trieu|nghin/.test(String(text).toLowerCase()))return 'stat';
    if(/[“”"]/.test(text)||/noi rang|chia se|phat bieu/.test(n))return 'quote';
    if(/(^|\s)(1|2|3|4|5)[.)\s]|top\s+\d|buoc\s+\d/.test(n))return 'list';
    if(/so voi|trong khi|nhung|tuy nhien/.test(n))return 'split';
    return index%3===1?'broll':'headline';
  }
  function assetHint(text,layout,visualMode='mixed'){
    const ks=keywords(text,3);const subject=ks.length?ks.join(', '):'chủ thể chính';
    if(visualMode==='upload')return `Media người dùng: ${subject}`;
    if(layout==='stat')return `Biểu đồ / số liệu: ${subject}`;
    if(layout==='quote')return `Chân dung / nguồn trích dẫn: ${subject}`;
    if(layout==='list')return `Icon + B-roll theo từng ý: ${subject}`;
    if(layout==='hook')return `Cảnh mở mạnh / close-up: ${subject}`;
    if(layout==='outro')return `Logo / CTA / cảnh kết: ${subject}`;
    return `B-roll minh họa: ${subject}`;
  }
  function allocateSeconds(groups,duration,pace){
    const total=clamp(duration||60,15,180),weights=groups.map(g=>Math.max(30,g.join(' ').length)),sum=weights.reduce((a,b)=>a+b,0)||1;
    const requestedMin=pace==='fast'?2.2:pace==='slow'?4.0:3.0;
    const max=pace==='fast'?6.0:pace==='slow'?12.0:8.5;
    const min=Math.min(requestedMin,Math.max(1.2,total/Math.max(1,groups.length)*.72));
    let values=weights.map(w=>clamp(total*w/sum,min,max));
    for(let pass=0;pass<24;pass++){
      const current=values.reduce((a,b)=>a+b,0),diff=total-current;
      if(Math.abs(diff)<.005)break;
      const idx=values.map((v,i)=>({v,i})).filter(x=>diff>0?x.v<max-.001:x.v>min+.001).map(x=>x.i);
      if(!idx.length)break;
      const adjustableWeight=idx.reduce((a,i)=>a+weights[i],0)||idx.length;
      for(const i of idx){
        const share=diff*(weights[i]/adjustableWeight);
        values[i]=clamp(values[i]+share,min,max);
      }
    }
    values=values.map(v=>Math.round(v*10)/10);
    let delta=Math.round((total-values.reduce((a,b)=>a+b,0))*10)/10;
    if(Math.abs(delta)>=.1){
      const order=values.map((v,i)=>({v,i,w:weights[i]})).sort((a,b)=>b.w-a.w);
      for(const x of order){
        const next=clamp(values[x.i]+delta,min,max),used=Math.round((next-values[x.i])*10)/10;
        values[x.i]=Math.round(next*10)/10;delta=Math.round((delta-used)*10)/10;if(Math.abs(delta)<.1)break;
      }
    }
    return values;
  }
  function sceneWarnings(scene,context={}){
    const out=[];const text=clean(scene?.text);const sec=Number(scene?.seconds)||0;
    if(!text)out.push('Thiếu nội dung');
    if(sec<2.5)out.push('Cảnh quá ngắn');
    if(sec>12)out.push('Cảnh quá dài');
    if(text.length>Math.max(120,Math.round(sec*34)))out.push('Nội dung dài so với thời lượng');
    if(context.visualMode==='upload'&&!context.hasMedia)out.push('Chưa có media người dùng');
    if(!clean(scene?.assetHint))out.push('Thiếu gợi ý hình ảnh');
    return out;
  }
  function buildPlan(input={}){
    const text=clean(input.text);const parts=sentences(text);if(!parts.length)return {version:'10.37.0',scenes:[],totalSeconds:0,warnings:['Chưa có nội dung']};
    const count=Math.min(parts.length,targetSceneCount(input.duration,input.pace,parts.length));const groups=groupBalanced(parts,count);const seconds=allocateSeconds(groups,input.duration,input.pace);
    const scenes=groups.map((g,index)=>{const body=clean(g.join(' '));const layout=layoutFor(body,index,groups.length);const scene={id:uid(),headline:headline(g[0]||body,index,groups.length),text:body,seconds:seconds[index],layout,assetHint:assetHint(body,layout,input.visualMode),templateId:'',templateName:'',locked:false};scene.warnings=sceneWarnings(scene,input);return scene});
    const totalSeconds=Math.round(scenes.reduce((s,x)=>s+Number(x.seconds||0),0)*10)/10;
    return {version:'10.37.0',generatedAt:Date.now(),topic:input.topic||'auto',pace:input.pace||'medium',visualMode:input.visualMode||'mixed',ratio:input.ratio||'9:16',totalSeconds,scenes,warnings:scenes.flatMap((s,i)=>s.warnings.map(w=>`Cảnh ${i+1}: ${w}`))};
  }
  function refresh(plan,context={}){const next={...plan,scenes:(plan?.scenes||[]).map(s=>({...s,warnings:sceneWarnings(s,context)}))};next.totalSeconds=Math.round(next.scenes.reduce((sum,s)=>sum+(Number(s.seconds)||0),0)*10)/10;next.warnings=next.scenes.flatMap((s,i)=>s.warnings.map(w=>`Cảnh ${i+1}: ${w}`));return next}
  function splitScene(plan,index){const scenes=(plan?.scenes||[]).map(s=>({...s}));const s=scenes[index];if(!s)return refresh({...plan,scenes});const parts=sentences(s.text);let a='',b='';if(parts.length>1){const cut=Math.ceil(parts.length/2);a=clean(parts.slice(0,cut).join(' '));b=clean(parts.slice(cut).join(' '))}else{const words=clean(s.text).split(/\s+/);const cut=Math.max(1,Math.ceil(words.length/2));a=words.slice(0,cut).join(' ');b=words.slice(cut).join(' ')}if(!b)return refresh({...plan,scenes});const half=Math.max(1.5,Number(s.seconds||6)/2);const first={...s,id:uid(),text:a,headline:headline(a,index,scenes.length+1),seconds:Math.round(half*10)/10};const second={...s,id:uid(),text:b,headline:headline(b,index+1,scenes.length+1),seconds:Math.round((Number(s.seconds||6)-half)*10)/10};scenes.splice(index,1,first,second);return refresh({...plan,scenes})}
  function mergeNext(plan,index){const scenes=(plan?.scenes||[]).map(s=>({...s}));if(index<0||index>=scenes.length-1)return refresh({...plan,scenes});const a=scenes[index],b=scenes[index+1];a.text=clean(`${a.text} ${b.text}`);a.headline=clean(a.headline||b.headline).slice(0,72);a.seconds=Math.round((Number(a.seconds||0)+Number(b.seconds||0))*10)/10;a.assetHint=clean(a.assetHint||b.assetHint);scenes.splice(index+1,1);return refresh({...plan,scenes})}
  function move(plan,index,delta){const scenes=(plan?.scenes||[]).map(s=>({...s}));const to=index+delta;if(index<0||to<0||index>=scenes.length||to>=scenes.length)return refresh({...plan,scenes});const [item]=scenes.splice(index,1);scenes.splice(to,0,item);return refresh({...plan,scenes})}
  return {clean,sentences,keywords,targetSceneCount,groupBalanced,layoutFor,assetHint,sceneWarnings,buildPlan,refresh,splitScene,mergeNext,move};
});
