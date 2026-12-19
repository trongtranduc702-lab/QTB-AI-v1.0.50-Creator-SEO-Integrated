(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.QTBTemplateSmartEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const normalizeText=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/[^a-z0-9\s]+/g,' ').replace(/\s+/g,' ').trim();
  const hasKeyword=(text,word)=>{const hay=` ${normalizeText(text)} `,needle=` ${normalizeText(word)} `;return needle.trim()?hay.includes(needle):false};
  const includesAny=(text,words)=>words.some(word=>hasKeyword(text,word));
  const countHits=(text,words)=>words.reduce((sum,word)=>sum+(hasKeyword(text,word)?1:0),0);
  const DOMAIN_KEYWORDS={
    tech:['tech','cong nghe','ai','tri tue nhan tao','phan mem','smartphone','dien thoai','chip','robot','cyber','bao mat','security','ung dung','app','digital','he thong','system','startup cong nghe'],
    finance:['tai chinh','chung khoan','co phieu','bitcoin','crypto','ngan hang','lai suat','dau tu','kinh te','doanh nghiep','business','market','thi truong','gia vang'],
    realestate:['bat dong san','nha dat','can ho','chung cu','du an','villa','bds','real estate','bat dong san'],
    sports:['the thao','bong da','cau thu','doi bong','tran dau','giai dau','football','soccer','sports','tennis','basketball'],
    health:['suc khoe','y te','benh','bac si','benh vien','dinh duong','thuoc','health','medical','wellness'],
    travel:['du lich','dia diem','khach san','tour','chuyen di','bien','nui','travel','destination','hotel','resort','hanh trinh'],
    education:['education','campus','school','giao duc','hoc tap','hoc sinh','sinh vien','truong hoc','bai hoc','kien thuc','huong dan','tutorial','explain','giai thich','khoa hoc'],
    entertainment:['giai tri','phim','dien vien','ca si','am nhac','concert','show','entertainment','premiere','showbiz'],
    auto:['auto','automotive','o to','xe hoi','xe dien','showroom','car','motor','dong co','mau xe'],
    current:['tin tuc','moi nhat','hom nay','cap nhat','su kien','thong bao','bao cao','breaking','news','thoi su','chinh sach'],
    story:['cau chuyen','ke chuyen','drama','cam xuc','dong luc','bi mat','su that','story','motivation','hanh trinh cuoc doi'],
    media:['video','noi dung','social','truyen thong','media','creator','kenh','youtube','tiktok']
  };
  const STYLE_KEYWORDS={
    viral:['viral','tiktok','top ','top\n','meo','bi mat','soc','bat ngo','nhanh','trend','xu huong'],
    cinematic:['dien anh','cinematic','cam xuc','dong luc','luxury','lich su','cau chuyen','truyen cam hung'],
    news:['tin tuc','breaking','cap nhat','thoi su','bao cao','su kien'],
    minimal:['giai thich','huong dan','du lieu','so lieu','phan tich','tutorial','explain'],
    ads:['san pham','review','gia','uu dai','sale','khuyen mai','mua ngay','quang cao']
  };
  const PACE_KEYWORDS={fast:['nhanh','60 giay','30 giay','top ','viral','breaking','cap nhat nhanh','trend'],slow:['cham','cam xuc','cinematic','thu gian','sau lang','truyen cam hung']};
  const domainFromTemplate=t=>{
    const text=normalizeText(`${t?.id||''} ${t?.name||''} ${t?.description||''}`);
    for(const d of ['realestate','sports','health','travel','education','entertainment','auto','tech','finance'])if(countHits(text,DOMAIN_KEYWORDS[d]))return d;
    if(/current affairs|modern news|news media|news\//.test(String(t?.id||''))||includesAny(text,DOMAIN_KEYWORDS.current))return 'current';
    if(/historical|motivation|story/.test(text))return 'story';
    if(/creative|source led|article|demo scroll|free style|pixel/.test(text))return 'creative';
    return 'general';
  };
  const inferProfile=input=>{
    const raw=String(input?.text||'');const text=normalizeText(raw);
    const domainScores={};
    for(const [domain,words] of Object.entries(DOMAIN_KEYWORDS)){const hits=countHits(text,words);if(hits)domainScores[domain]=hits}
    const domains=Object.entries(domainScores).sort((a,b)=>b[1]-a[1]).map(([domain,score])=>({domain,score}));
    const styleScores={};for(const [style,words] of Object.entries(STYLE_KEYWORDS)){const hits=countHits(text,words);if(hits)styleScores[style]=hits}
    const inferredStyle=Object.entries(styleScores).sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
    const fast=countHits(text,PACE_KEYWORDS.fast),slow=countHits(text,PACE_KEYWORDS.slow);
    const inferredPace=fast>slow?'fast':slow>fast?'slow':raw.length>850?'slow':raw.length>0&&raw.length<220?'fast':'medium';
    const explicitTopic=String(input?.topic||'auto');
    const mappedTopic=explicitTopic==='finance'?'finance':explicitTopic==='tech'?'tech':explicitTopic==='travel'?'travel':explicitTopic==='education'?'education':explicitTopic==='drama'?'story':explicitTopic==='news'?'current':'';
    if(mappedTopic&&!domains.some(x=>x.domain===mappedTopic))domains.push({domain:mappedTopic,score:2,explicit:true});
    domains.sort((a,b)=>b.score-a.score);
    return {text,rawLength:raw.length,domains,topDomain:domains[0]?.domain||'',explicitTopic,style:String(input?.style||''),pace:String(input?.pace||''),inferredStyle,inferredPace};
  };
  const familyKey=id=>String(id||'').replace(/-sfx$/,'').replace(/-(light|dark)$/,'');
  const reasonLabel={tech:'Công nghệ / AI',finance:'Tài chính',realestate:'Bất động sản',sports:'Thể thao',health:'Sức khỏe',travel:'Du lịch',education:'Giáo dục',entertainment:'Giải trí',auto:'Ô tô',current:'Tin tức / thời sự',story:'Kể chuyện',media:'Nội dung số',creative:'Sáng tạo'};
  function scoreTemplate(template,ctx,learning,favorites,recents,tone){
    if(!template?.renderable)return {score:-999,reasons:[]};
    const profile=ctx?.profile||inferProfile(ctx||{});let score=6;const reasons=[];
    const domain=domainFromTemplate(template);const domainIndex=profile.domains.findIndex(x=>x.domain===domain);
    if(domainIndex===0){score+=13;reasons.push(`Khớp ${reasonLabel[domain]||domain}`)}else if(domainIndex===1){score+=7;reasons.push(`Liên quan ${reasonLabel[domain]||domain}`)}else if(domainIndex>1){score+=3}
    if(profile.explicitTopic&&profile.explicitTopic!=='auto'&&template.topic===profile.explicitTopic){score+=7;reasons.push('Đúng chủ đề đã chọn')}
    const wantedStyle=profile.style||profile.inferredStyle;if(wantedStyle&&template.style===wantedStyle){score+=5;reasons.push(`Hợp phong cách ${wantedStyle}`)}
    const wantedPace=profile.pace||profile.inferredPace;if(wantedPace&&template.pace===wantedPace){score+=3;reasons.push(`Nhịp ${wantedPace==='fast'?'nhanh':wantedPace==='slow'?'chậm':'vừa'}`)}
    if(profile.rawLength>650&&/source-led|article|briefing|ledger|canvas/.test(String(template.id))){score+=2.5;reasons.push('Hợp nội dung dài')}
    if(profile.rawLength>0&&profile.rawLength<220&&/pixel|free-style|sports|premiere/.test(String(template.id))){score+=1.7;reasons.push('Hợp nội dung ngắn')}
    if(tone&&tone!=='all'&&template.variant===tone){score+=2;reasons.push(tone==='light'?'Đúng tông sáng':'Đúng tông tối')}
    const learned=learning||{};const idCount=Number(learned.templates?.[template.id]||0);const famCount=Number(learned.families?.[familyKey(template.id)]||0);const topicCount=Number(learned.topics?.[template.topic]||0);
    const learningBoost=clamp(idCount*.55+famCount*.28+topicCount*.12,0,4);if(learningBoost){score+=learningBoost;if(learningBoost>=1.3)reasons.push('Hợp thói quen chọn mẫu')}
    if(favorites?.has?.(template.id)){score+=1.8;reasons.push('Đã lưu yêu thích')}
    const recentIndex=Array.isArray(recents)?recents.indexOf(template.id):-1;if(recentIndex>=0)score+=Math.max(.2,1.1-recentIndex*.09);
    if(domain==='creative'&&!profile.topDomain)score+=2;
    return {score,reasons:[...new Set(reasons)].slice(0,3),domain};
  }
  function rankTemplates(templates,input,options={}){
    const profile=inferProfile(input||{});const learning=options.learning||{};const favorites=options.favorites||new Set();const recents=options.recents||[];const tone=options.tone||'all';
    const scored=(templates||[]).map(template=>({template,...scoreTemplate(template,{profile},learning,favorites,recents,tone)})).filter(x=>x.score>-900).sort((a,b)=>b.score-a.score||String(a.template.name).localeCompare(String(b.template.name),'vi'));
    const picked=[];const families=new Set();const domains=new Map();
    for(const row of scored){const family=familyKey(row.template.id);const d=row.domain||'general';const dCount=domains.get(d)||0;if(families.has(family))continue;if(dCount>=2&&scored.some(x=>!families.has(familyKey(x.template.id))&&(domains.get(x.domain||'general')||0)<2))continue;picked.push(row);families.add(family);domains.set(d,dCount+1);if(picked.length>=3)break}
    const max=picked[0]?.score||0;return picked.map((row,index)=>({...row,rank:index+1,confidence:clamp(Math.round(56+(row.score-Math.max(0,max-10))*4),55,96)}));
  }
  function learn(previous,template,weight=1){const next=JSON.parse(JSON.stringify(previous||{}));next.templates=next.templates||{};next.families=next.families||{};next.topics=next.topics||{};const bump=(obj,key,value)=>{if(!key)return;obj[key]=clamp(Number(obj[key]||0)+value,0,20)};bump(next.templates,template?.id,weight);bump(next.families,familyKey(template?.id),weight);bump(next.topics,template?.topic,weight*.7);next.updatedAt=Date.now();return next}
  return {normalizeText,inferProfile,domainFromTemplate,scoreTemplate,rankTemplates,learn,familyKey,reasonLabel};
});
