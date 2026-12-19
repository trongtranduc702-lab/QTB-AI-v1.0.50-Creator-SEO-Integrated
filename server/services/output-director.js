'use strict';

const clean = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
const hasAny = (text, words) => words.some(w => text.includes(w));

function templateRhythm(templateId='', pace='medium') {
  const id=clean(templateId.replace(/[\/_-]+/g,' '));
  const isNews=String(templateId).startsWith('news/');
  const isSports=hasAny(id,['sports','arena']);
  const isBusiness=hasAny(id,['business','terminal','ledger','market']);
  const isTech=hasAny(id,['tech','pixel','demo']);
  const isTravel=hasAny(id,['travel','postcard']);
  const isHealth=hasAny(id,['health','briefing']);
  const isShowcase=hasAny(id,['showcase','magazine','premiere']);
  const paceFactor=pace==='fast'?.82:pace==='slow'?1.2:1;
  let base=isNews
    ? {hook:[2.2,3.2],body:[3.5,6.4],ending:[2.2,3.6],maxSameTransition:3,brollTarget:.58,transitionBias:'clean'}
    : {hook:[1.5,2.6],body:[2.5,5.2],ending:[1.8,3.4],maxSameTransition:2,brollTarget:.66,transitionBias:'cinematic'};
  if(isSports) base={...base,hook:[1.3,2.2],body:[2.0,4.0],brollTarget:.82,transitionBias:'energetic'};
  else if(isBusiness||isHealth) base={...base,body:[3.8,6.8],brollTarget:.48,transitionBias:'clean'};
  else if(isTech) base={...base,body:[2.4,4.8],brollTarget:.68,transitionBias:'technical'};
  else if(isTravel||isShowcase) base={...base,body:[3.0,5.8],brollTarget:.78,transitionBias:'cinematic'};
  const scale=range=>range.map(x=>Number((x*paceFactor).toFixed(2)));
  return {...base,hook:scale(base.hook),body:scale(base.body),ending:scale(base.ending),pace};
}


function contentProfile(input='') {
  const text=clean(input);
  const groups=[
    ['sports',['the thao','bong da','football','soccer','athlete','stadium','tran dau','giai dau','sports']],
    ['business',['kinh doanh','doanh nghiep','business','finance','tai chinh','chung khoan','stock','market','startup','sales','marketing']],
    ['tech',['ai','cong nghe','technology','software','phan mem','robot','chip','computer','may tinh','data','du lieu']],
    ['travel',['du lich','travel','hotel','khach san','beach','bien','tourism','destination','thanh pho']],
    ['health',['suc khoe','health','doctor','bac si','hospital','benh vien','fitness','wellness','nutrition']],
    ['education',['giao duc','education','student','hoc sinh','school','truong hoc','classroom','learning']],
    ['realestate',['bat dong san','real estate','property','can ho','apartment','nha dat','villa']],
    ['entertainment',['giai tri','entertainment','celebrity','dien vien','ca si','movie','film','music','am nhac']],
    ['auto',['o to','oto','car','automotive','vehicle','xe hoi','showroom']],
    ['news',['tin tuc','news','breaking','bao chi','phong vien','journalist','su kien']],
  ];
  let best={id:'creative',score:0};
  for(const [id,terms] of groups){let score=0;for(const term of terms){const t=clean(term);if(!t)continue;if(t.includes(' ')?text.includes(t):new RegExp(`(^| )${t}( |$)`).test(text))score+=t.includes(' ')?3:1;}if(score>best.score)best={id,score};}
  return best;
}

function chooseTemplate(templateIds=[], context={}) {
  const ids=Array.from(new Set((templateIds||[]).map(String).filter(Boolean)));
  if(!ids.length) return {id:'',score:0,reasons:[]};
  const raw=`${context.text||''} ${context.topic||''} ${context.style||''}`;
  const profile=contentProfile(raw);
  const style=clean(context.style||'');
  const pace=String(context.pace||'medium');
  const ratio=String(context.ratio||'9:16');
  const ranked=ids.map(id=>{
    const n=clean(id.replace(/[\/_-]+/g,' ')); let score=0; const reasons=[];
    const add=(v,r)=>{score+=v;if(r)reasons.push(r)};
    if(profile.id!=='creative'&&n.includes(profile.id)){add(70,`đúng nhóm ${profile.id}`)}
    if(profile.id==='realestate'&&n.includes('real estate'))add(75,'đúng nhóm bất động sản');
    if(profile.id==='entertainment'&&(n.includes('entertainment')||n.includes('premiere')||n.includes('magazine')))add(65,'đúng nhóm giải trí');
    if(profile.id==='auto'&&(n.includes('auto')||n.includes('showroom')))add(70,'đúng nhóm ô tô');
    if(profile.id==='education'&&(n.includes('education')||n.includes('campus')))add(70,'đúng nhóm giáo dục');
    if(profile.id==='news'&&String(id).startsWith('news/'))add(40,'đúng dạng tin tức');
    if(style.includes('dark')&&n.includes('dark'))add(18,'khớp dark');
    if(style.includes('light')&&n.includes('light'))add(18,'khớp light');
    if(style.includes('pixel')&&n.includes('pixel'))add(45,'khớp pixel');
    if(style.includes('cinematic')&&(n.includes('free style')||n.includes('source led')||n.includes('premiere')||n.includes('showcase')))add(22,'khớp cinematic');
    if(style.includes('minimal')&&(n.includes('briefing')||n.includes('light')||n.includes('current affairs')))add(14,'khớp tối giản');
    if(pace==='fast'&&(n.includes('sports')||n.includes('pixel')||n.includes('sfx')))add(12,'hợp nhịp nhanh');
    if(pace==='slow'&&(n.includes('briefing')||n.includes('source led')||n.includes('postcard')))add(10,'hợp nhịp chậm');
    if(ratio==='9:16'&&String(id).startsWith('news/'))add(4,'hợp short vertical');
    if(n.includes('free style'))add(profile.score?4:26,'fallback linh hoạt');
    if(n.includes('modern news canvas')&&profile.id==='news')add(28,'news tổng quát');
    return {id,score,reasons:reasons.slice(0,4)};
  }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
  return ranked[0];
}

function cueText(scene={}) { return clean(`${scene.caption||''} ${scene.headline||''} ${scene.reason||''} ${scene.narration||''} ${scene.visualBrief||''} ${scene.assetQuery||''}`); }

function contextualTransition(scene={}, previous={}, next={}, opts={}) {
  const allowed=Array.isArray(opts.allowedTransitions)&&opts.allowedTransitions.length?opts.allowedTransitions:['cut','fade'];
  const allow=t=>allowed.includes(t);
  const profile=opts.profile||templateRhythm(opts.templateId,opts.pace);
  const text=cueText(scene), prev=cueText(previous), following=cueText(next);
  const role=scene.sceneRole||opts.role||'body';
  if(role==='ending') return allow('fade')?'fade':'cut';
  if(role==='hook') {
    if(profile.transitionBias==='energetic'&&allow('zoom')) return 'zoom';
    return allow('cut')?'cut':allowed[0];
  }
  const changeCue=hasAny(text,['nhung','tuy nhien','nguoc lai','trong khi','mat khac','but','however','instead','meanwhile','versus','vs']);
  const sequenceCue=hasAny(text,['buoc','dau tien','tiep theo','sau do','cuoi cung','step','first','next','then','finally']);
  const revealCue=hasAny(text,['bat ngo','bi mat','su that','ket qua','reveal','secret','result','surprise']);
  const motion=String(scene.cameraMove||'');
  if(changeCue) {
    if(allow('slide_left')) return 'slide_left';
    if(allow('slide_right')) return 'slide_right';
  }
  if(sequenceCue) {
    if(allow('slide_right')) return 'slide_right';
    if(allow('slide_left')) return 'slide_left';
  }
  if(revealCue && profile.transitionBias!=='clean' && allow('zoom')) return 'zoom';
  if(profile.transitionBias==='energetic' && ['crash_zoom','whip_left','whip_right','handheld'].includes(motion) && allow('whip')) return 'whip';
  if(profile.transitionBias==='technical' && allow('slide_right') && (text.includes('ai')||text.includes('cong nghe')||text.includes('du lieu')||text.includes('system')||text.includes('data'))) return 'slide_right';
  // If adjacent beats share very little vocabulary, a soft fade communicates a topic shift.
  const words=s=>new Set(clean(s).split(' ').filter(x=>x.length>3));
  const a=words(prev),b=words(following||text); let overlap=0; for(const x of a) if(b.has(x)) overlap++;
  if(a.size>=3&&b.size>=3&&overlap===0&&allow('fade')) return 'fade';
  return allow('cut')?'cut':allowed[0];
}

function directTransitions(scenes=[], opts={}) {
  const profile=opts.profile||templateRhythm(opts.templateId,opts.pace);
  const allowed=opts.allowedTransitions||['cut','fade'];
  const out=scenes.map((scene,index,list)=>({...scene,transition:contextualTransition(scene,list[index-1],list[index+1],{...opts,profile,allowedTransitions:allowed})}));
  // Avoid mechanical repetition of stylized transitions.
  let run=0,last='';
  for(let i=0;i<out.length;i++){
    const t=out[i].transition; run=t===last?run+1:1; last=t;
    if(t!=='cut'&&t!=='fade'&&run>profile.maxSameTransition){
      out[i].transition=allowed.includes('cut')?'cut':allowed[0];run=1;last=out[i].transition;
    }
  }
  return out;
}

function rhythmInstruction(templateId,pace='medium'){
  const p=templateRhythm(templateId,pace);
  return `Nhịp template: hook ${p.hook[0]}-${p.hook[1]}s, body ${p.body[0]}-${p.body[1]}s, ending ${p.ending[0]}-${p.ending[1]}s; mục tiêu B-roll khoảng ${Math.round(p.brollTarget*100)}% số cảnh; transition bias ${p.transitionBias}. Chuyển cảnh phải diễn đạt quan hệ giữa hai ý, không dùng hiệu ứng chỉ để trang trí.`;
}


const STRONG_CAMERA_MOVES = new Set(['crash_zoom','whip_left','whip_right','handheld']);
const SOFT_CAMERA_MOVES = ['static','push_in','pull_out','pan_left','pan_right','tracking','parallax'];

function nearestBoundary(value, boundaries, tolerance){
  const n=Number(value); if(!Number.isFinite(n)) return n;
  let best=n,delta=Infinity;
  for(const b of boundaries){ const d=Math.abs(b-n); if(d<delta){delta=d;best=b;} }
  return delta<=tolerance?Number(best.toFixed(3)):n;
}

function snapCutsToTranscript(scenes=[], segments=[], opts={}){
  const pace=String(opts.pace||'medium');
  const tolerance=Number.isFinite(Number(opts.tolerance))?Number(opts.tolerance):(pace==='fast'?.28:pace==='slow'?.55:.40);
  const minDuration=Math.max(.8,Number(opts.minDuration||.8));
  const boundaries=[...new Set((Array.isArray(segments)?segments:[]).flatMap(seg=>[Number(seg?.start),Number(seg?.end)]).filter(Number.isFinite).filter(x=>x>=0).map(x=>Number(x.toFixed(3))))].sort((a,b)=>a-b);
  if(!boundaries.length) return (scenes||[]).map(x=>({...x}));
  const maxSource=boundaries[boundaries.length-1]; let previousEnd=-Infinity;
  return (scenes||[]).map((scene,index)=>{
    const copy={...scene};
    if(copy.locked===true) { previousEnd=Number(copy.end)||previousEnd; return copy; }
    const originalStart=Number(copy.start), originalEnd=Number(copy.end);
    if(!Number.isFinite(originalStart)||!Number.isFinite(originalEnd)||originalEnd<=originalStart){return copy;}
    let start=nearestBoundary(originalStart,boundaries,tolerance);
    let end=nearestBoundary(originalEnd,boundaries,tolerance);
    if(index>0 && Number.isFinite(previousEnd) && start<previousEnd) start=previousEnd;
    start=Math.max(0,Math.min(start,maxSource)); end=Math.max(start,Math.min(end,maxSource));
    if(end-start<minDuration){
      start=Math.max(index>0&&Number.isFinite(previousEnd)?previousEnd:0,originalStart);
      end=Math.max(start+minDuration,originalEnd);
      end=Math.min(maxSource,end);
    }
    if(end-start>=minDuration){copy.start=Number(start.toFixed(3));copy.end=Number(end.toFixed(3));}
    previousEnd=Number(copy.end)||previousEnd;
    return copy;
  });
}

function directCameraMoves(scenes=[], opts={}){
  const allowed=Array.isArray(opts.allowedCameraMoves)&&opts.allowedCameraMoves.length?opts.allowedCameraMoves:SOFT_CAMERA_MOVES;
  const profile=opts.profile||templateRhythm(opts.templateId,opts.pace);
  const preferred=profile.transitionBias==='energetic'
    ? ['push_in','tracking','pan_right','static','pan_left','pull_out']
    : profile.transitionBias==='technical'
      ? ['static','push_in','pan_right','tracking','pull_out','pan_left']
      : profile.transitionBias==='clean'
        ? ['static','push_in','pull_out','pan_right','pan_left']
        : ['push_in','pan_right','static','tracking','pan_left','pull_out','parallax'];
  const pool=preferred.filter(x=>allowed.includes(x));
  const fallback=pool[0]||allowed[0]||'static';
  let last='',run=0,lastStrong=-99;
  return (scenes||[]).map((scene,index,list)=>{
    const out={...scene};
    let move=allowed.includes(out.cameraMove)?out.cameraMove:fallback;
    const role=out.sceneRole||(index===0?'hook':index===list.length-1?'ending':'body');
    if(out.locked!==true){
      const repeated=move===last ? run+1 : 1;
      const strong=STRONG_CAMERA_MOVES.has(move);
      if((repeated>2) || (strong && index-lastStrong<3)){
        const candidates=(role==='ending'?['pull_out','static','pan_left','pan_right']:role==='hook'?['push_in','tracking','static','pan_right']:preferred).filter(x=>allowed.includes(x)&&x!==last&&!STRONG_CAMERA_MOVES.has(x));
        move=candidates[0]||fallback;
      }
      if(role==='ending' && STRONG_CAMERA_MOVES.has(move)) move=(allowed.includes('pull_out')?'pull_out':allowed.includes('static')?'static':fallback);
      const maxIntensity=STRONG_CAMERA_MOVES.has(move)?.78:role==='hook'?.82:.72;
      out.cameraIntensity=Math.min(maxIntensity,Math.max(.2,Number(out.cameraIntensity)||.6));
    }
    run=move===last?run+1:1; last=move; if(STRONG_CAMERA_MOVES.has(move)) lastStrong=index;
    out.cameraMove=move;
    return out;
  });
}

function polishPlan(scenes=[], opts={}){
  const profile=opts.profile||templateRhythm(opts.templateId,opts.pace);
  const camera=directCameraMoves(scenes,{...opts,profile});
  return directTransitions(camera,{...opts,profile});
}

function evaluatePlanQuality(scenes=[], opts={}){
  const list=Array.isArray(scenes)?scenes:[]; const issues=[];
  const profile=opts.profile||templateRhythm(opts.templateId,opts.pace);
  let cameraRun=0,lastCamera='',strongCount=0,stylizedCount=0;
  for(let i=0;i<list.length;i++){
    const s=list[i]||{}; const move=String(s.cameraMove||'static'); const transition=String(s.transition||'cut');
    cameraRun=move===lastCamera?cameraRun+1:1; lastCamera=move;
    if(STRONG_CAMERA_MOVES.has(move)) strongCount++;
    if(!['cut','fade',''].includes(transition)) stylizedCount++;
    if(cameraRun>=3 && s.locked!==true) issues.push({severity:'warn',code:'camera_repetition',title:`Cảnh ${i+1} lặp camera move`,detail:`${move} xuất hiện ${cameraRun} cảnh liên tiếp; nên đổi nhịp camera.`,sceneIndex:i});
    const prev=list[i-1]||{};
    if(i>0 && STRONG_CAMERA_MOVES.has(move) && STRONG_CAMERA_MOVES.has(String(prev.cameraMove||''))) issues.push({severity:'warn',code:'camera_too_aggressive',title:`Cảnh ${i+1} dùng motion mạnh liên tiếp`,detail:'Hai cảnh liền nhau đều dùng camera move mạnh; nên xen một shot sạch để dễ xem.',sceneIndex:i});
    if(i>0 && s.assetId && prev.assetId && String(s.assetId)===String(prev.assetId) && !s.assetLocked && !prev.assetLocked) issues.push({severity:'warn',code:'broll_adjacent_repeat',title:`Cảnh ${i+1} lặp B-roll liền cảnh`,detail:'Hai cảnh liên tiếp đang dùng cùng asset; nên chọn candidate khác nếu còn phù hợp.',sceneIndex:i});
    const role=s.sceneRole||(i===0?'hook':i===list.length-1?'ending':'body'); const range=profile[role]||profile.body;
    const duration=Number.isFinite(Number(s.seconds))?Number(s.seconds):(Number(s.end)-Number(s.start));
    if(Number.isFinite(duration)&&duration>Math.max(4.8,Number(range?.[1]||5.2)*.95)&&move==='static'&&s.locked!==true) issues.push({severity:'warn',code:'scene_too_static',title:`Cảnh ${i+1} hơi tĩnh`,detail:`${duration.toFixed(1)}s nhưng camera vẫn static; nên thêm push/pan nhẹ.`,sceneIndex:i});
    if(Number.isFinite(duration)&&duration>Math.max(12,Number(range?.[1]||8)*1.75)) issues.push({severity:'warn',code:'scene_rhythm_slow',title:`Cảnh ${i+1} dài hơn nhịp template`,detail:`${duration.toFixed(1)}s; template ${role} thường khoảng ${range[0]}-${range[1]}s.`,sceneIndex:i});
  }
  if(list.length>=5 && strongCount/Math.max(1,list.length)>.34) issues.push({severity:'warn',code:'camera_aggressive_density',title:'Camera move mạnh hơi dày',detail:`${strongCount}/${list.length} cảnh dùng motion mạnh; nên giảm để các cú nhấn có giá trị hơn.`});
  if(list.length>=5 && stylizedCount/Math.max(1,list.length)>.5) issues.push({severity:'warn',code:'transition_density',title:'Transition hiệu ứng hơi dày',detail:`${stylizedCount}/${list.length} cảnh dùng transition stylized; hard cut/fade nên chiếm phần lớn để video sạch hơn.`});
  return {issues,strongCameraCount:strongCount,stylizedTransitionCount:stylizedCount};
}

module.exports={templateRhythm,contextualTransition,directTransitions,rhythmInstruction,contentProfile,chooseTemplate,snapCutsToTranscript,directCameraMoves,polishPlan,evaluatePlanQuality};
