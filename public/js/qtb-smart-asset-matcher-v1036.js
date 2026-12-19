(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.QTBAssetSmartMatcher=factory()})(typeof self!=='undefined'?self:this,function(){'use strict';
  const STOP=new Set('va la cua cho voi trong mot nhung cac co khi duoc tu den tren theo tai nay kia do thi se da dang vao ra lai hon rat nhu neu de ve sau truoc video canh scene b roll minh hoa hinh anh media asset'.split(/\s+/));
  const DOMAIN=[
    {id:'tech',terms:['ai','artificial','intelligence','cong nghe','technology','server','cloud','robot','phan mem','software','chip','may tinh','computer'],stock:'artificial intelligence technology office'},
    {id:'finance',terms:['tai chinh','finance','chung khoan','stock','co phieu','money','ngan hang','bank','dau tu','investment','kinh te','economy'],stock:'finance stock market business'},
    {id:'realestate',terms:['bat dong san','real estate','can ho','apartment','nha dat','property','chung cu','house','villa'],stock:'real estate apartment property'},
    {id:'sports',terms:['the thao','sports','bong da','football','soccer','van dong vien','athlete','san van dong','stadium','tap luyen','training'],stock:'sports athlete stadium training'},
    {id:'travel',terms:['du lich','travel','tourism','khach san','hotel','bien','beach','thanh pho','city','phong canh','landscape'],stock:'travel city landscape tourism'},
    {id:'education',terms:['giao duc','education','hoc sinh','student','truong hoc','school','lop hoc','classroom','hoc tap','learning'],stock:'education classroom student learning'},
    {id:'health',terms:['suc khoe','health','bac si','doctor','benh vien','hospital','fitness','wellness','dinh duong','nutrition'],stock:'health wellness doctor hospital'},
    {id:'food',terms:['am thuc','food','nau an','cooking','mon an','meal','restaurant','ca phe','coffee'],stock:'food cooking restaurant meal'},
    {id:'news',terms:['tin tuc','news','breaking','bao chi','journalist','phong vien','newsroom'],stock:'news newsroom breaking news'},
    {id:'business',terms:['doanh nghiep','business','cong ty','company','startup','marketing','ban hang','sales'],stock:'business team office marketing'}
  ];
  function norm(v){return String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim()}
  function tokens(v){return [...new Set(norm(v).split(' ').filter(x=>x.length>1&&!STOP.has(x)&&!/^[0-9]+$/.test(x)))]}
  function phrases(v){const t=tokens(v),out=[];for(let n=3;n>=2;n--)for(let i=0;i<=t.length-n;i++)out.push(t.slice(i,i+n).join(' '));return [...new Set(out)].slice(0,18)}
  function intentTerms(v){const n=norm(v);const verbs=['chay','di','lam','tao','xay','mo','dong','tang','giam','mua','ban','hoc','day','tap','an','uong','lai','choi','thi dau','travel','walk','run','build','create','open','close','rise','fall','buy','sell','learn','teach','train','cook','drive','play'];return verbs.filter(x=>n.includes(x)).slice(0,5)}
  function orientation(asset){const w=Number(asset?.width||0),h=Number(asset?.height||0);if(!w||!h)return'unknown';const r=w/h;if(r>1.18)return'landscape';if(r<.85)return'portrait';return'square'}
  function wantedOrientation(ratio){return ratio==='16:9'?'landscape':ratio==='1:1'?'square':'portrait'}
  function preferredType(layout){return ['hook','broll','outro','split'].includes(String(layout||''))?'video':['stat','quote','headline','list'].includes(String(layout||''))?'image':'any'}
  function domainFor(text){const n=norm(text);let best=null,score=0;for(const d of DOMAIN){let s=0;for(const raw of d.terms){const t=norm(raw);if(!t)continue;if(t.includes(' ')?n.includes(t):new RegExp(`(^| )${t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}( |$)`).test(n))s+=t.includes(' ')?3:1}if(s>score){score=s;best=d}}return score?best:null}
  function sceneQuery(scene,ctx={}){const raw=`${scene?.headline||''} ${scene?.text||scene?.caption||scene?.narration||''} ${scene?.assetHint||scene?.assetQuery||''} ${ctx.topic||''}`;const tk=tokens(raw).slice(0,8);return tk.join(' ')}
  function stockQuery(scene,ctx={}){const raw=`${scene?.headline||''} ${scene?.text||''} ${scene?.assetHint||''} ${ctx.topic||''}`;const d=domainFor(raw);const tk=tokens(raw).filter(x=>x.length>2).slice(0,3);return `${d?.stock||'cinematic b roll'} ${tk.join(' ')}`.replace(/\s+/g,' ').trim().slice(0,120)}
  function rankAssets(assets,scene,ctx={},opts={}){
    const queryText=`${scene?.headline||''} ${scene?.text||scene?.caption||scene?.narration||''} ${scene?.assetHint||scene?.assetQuery||''} ${ctx.topic||''}`;
    const q=tokens(queryText),qset=new Set(q),d=domainFor(queryText),want= wantedOrientation(ctx.ratio||'9:16'),type=preferredType(scene?.layout),used=opts.usedIds instanceof Set?opts.usedIds:new Set(opts.usedIds||[]),usedCounts=opts.usedCounts||{};
    return (Array.isArray(assets)?assets:[]).map(a=>{
      const assetText=`${a?.name||''} ${(a?.tags||[]).join(' ')} ${a?.query||''} ${a?.description||''}`;const at=tokens(assetText),aset=new Set(at);let semantic=0,matched=[];
      for(const t of qset){if(aset.has(t)){semantic+=16;matched.push(t)}}
      const an=norm(assetText);const queryPhrases=[...new Set([...phrases(scene?.assetQuery||''),...phrases(queryText)])].slice(0,24);const phraseHits=queryPhrases.filter(ph=>an.includes(ph));if(phraseHits.length)semantic+=Math.min(58,phraseHits.reduce((sum,ph)=>sum+(ph.split(' ').length===3?24:14),0));
      const intents=intentTerms(queryText),intentHits=intents.filter(v=>v.includes(' ')?an.includes(v):aset.has(v));if(intentHits.length)semantic+=Math.min(26,intentHits.length*13);
      if(d){for(const term of d.terms){const nt=norm(term);if(nt&&an.includes(nt)){semantic+=nt.includes(' ')?20:8;break}}}
      if(scene?.assetHint&&an.includes(norm(scene.assetHint)))semantic+=30;
      if(scene?.assetQuery&&an.includes(norm(scene.assetQuery)))semantic+=34;
      let score=semantic,reasons=[];if(phraseHits.length)reasons.push(`khớp cụm “${phraseHits[0]}”`);else if(matched.length)reasons.push(`khớp ${matched.slice(0,3).join(', ')}`);if(intentHits.length)reasons.push(`đúng hành động ${intentHits.slice(0,2).join(', ')}`);if(d&&semantic>0)reasons.push(`đúng nhóm ${d.id}`);
      const visual=ctx?.visualDNA||{};const subjectTerms=Array.isArray(visual.subjectTerms)?visual.subjectTerms.map(norm).filter(Boolean):[];if(subjectTerms.length){const asetNorm=new Set(at.map(norm));const hits=subjectTerms.filter(t=>asetNorm.has(t));if(hits.length){score+=Math.min(30,hits.length*14);reasons.push(`giữ chủ thể ${hits.slice(0,2).join(', ')}`)}else if(opts.preferVisualSubject===true)score-=5}
      const ori=orientation(a);if(ori===want){score+=14;reasons.push(`đúng khung ${want}`)}else if(ori==='unknown')score+=2;else if(want==='square')score-=2;else score-=7;
      const aw=Number(a?.width||0),ah=Number(a?.height||0);if(aw>0&&ah>0){const targetRatio=ctx.ratio==='16:9'?16/9:ctx.ratio==='1:1'?1:ctx.ratio==='4:5'?4/5:9/16;const aspectDelta=Math.abs(Math.log((aw/ah)/targetRatio));if(aspectDelta<.12){score+=9;reasons.push('crop an toàn')}else if(aspectDelta<.32)score+=4;else if(aspectDelta>.72)score-=8;const shortEdge=Math.min(aw,ah);if(shortEdge>=1080){score+=8;reasons.push('nguồn nét')}else if(shortEdge>=720)score+=5;else if(shortEdge&&shortEdge<480)score-=8;}
      const mime=String(a?.mime||'');if(type!=='any'){if(mime.startsWith(`${type}/`)){score+=10;reasons.push(type==='video'?'B-roll động':'hợp layout tĩnh')}else score-=4}
      const seconds=Math.max(1.5,Number(scene?.seconds||((Number(scene?.end)||0)-(Number(scene?.start)||0))||4));const dur=Number(a?.duration||0);if(mime.startsWith('video/')&&dur){if(dur>=seconds*.8){score+=7;reasons.push('đủ thời lượng')}else if(dur<seconds*.45)score-=10}
      const repeats=Number(usedCounts[a?.id]||0)+(used.has(a?.id)?1:0);if(repeats){score-=16*repeats;reasons.push('đã dùng cảnh khác')}
      const previousId=String(opts.previousAssetId||'');if(previousId&&String(a?.id||'')===previousId){score-=34;reasons.push('tránh lặp asset liền cảnh')}
      const previousText=String(opts.previousAssetText||'');if(previousText&&String(a?.id||'')!==previousId){const prevDomain=domainFor(previousText);if(prevDomain&&d&&prevDomain.id===d.id){score+=4;reasons.push('giữ continuity chủ đề')}}
      const quality=semantic>=52?'strong':semantic>=24?'medium':'weak';const auto=semantic>=24&&score>=38;
      return{asset:a,score:Math.round(score),semantic,quality,auto,reasons:reasons.slice(0,4)}
    }).sort((a,b)=>b.score-a.score||b.semantic-a.semantic||Number(b.asset?.updatedAt||0)-Number(a.asset?.updatedAt||0));
  }
  function matchPlan(scenes,assets,ctx={},opts={}){const usedCounts={};let previousAssetId='',previousAssetText='';const rows=(Array.isArray(scenes)?scenes:[]).map((scene,index)=>{
    if(scene?.assetLocked&&scene?.assetId){usedCounts[scene.assetId]=(usedCounts[scene.assetId]||0)+1;const lockedAsset=(assets||[]).find(a=>String(a?.id||'')===String(scene.assetId));previousAssetId=String(scene.assetId);previousAssetText=`${lockedAsset?.name||''} ${(lockedAsset?.tags||[]).join(' ')}`;return{sceneIndex:index,assetId:scene.assetId,locked:true,score:100,candidates:[],query:scene.assetQuery||stockQuery(scene,ctx)}}
    const ranked=rankAssets(assets,scene,ctx,{usedCounts,previousAssetId,previousAssetText});const best=ranked.find(x=>x.auto)||null;if(best){usedCounts[best.asset.id]=(usedCounts[best.asset.id]||0)+1;previousAssetId=String(best.asset.id||'');previousAssetText=`${best.asset?.name||''} ${(best.asset?.tags||[]).join(' ')}`}else{previousAssetId='';previousAssetText=''}
    return{sceneIndex:index,assetId:best?.asset?.id||null,assetName:best?.asset?.name||'',score:best?.score||0,quality:best?.quality||'none',reasons:best?.reasons||[],query:stockQuery(scene,ctx),candidates:ranked.slice(0,3).map(x=>({id:x.asset.id,name:x.asset.name,mime:x.asset.mime,thumbUrl:x.asset.thumbUrl||'',score:x.score,quality:x.quality,reasons:x.reasons}))}
  });return{scenes:rows,assigned:rows.filter(x=>x.assetId).length,missing:rows.filter(x=>!x.assetId).length,total:rows.length}}
  return{norm,tokens,phrases,intentTerms,orientation,wantedOrientation,preferredType,domainFor,sceneQuery,stockQuery,rankAssets,matchPlan};
});
