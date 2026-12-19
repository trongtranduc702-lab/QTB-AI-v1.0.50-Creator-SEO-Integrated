import React, {useId} from 'react';
import {AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

type Colors = [string,string,string];
type Kind = 'paper-collage' | 'morph-story' | 'morph-flow' | 'paper-diorama';
type Scene = {headline:string; body?:string; durationFrames:number; imageSrc?:string};
type Point = [number,number];

const tau = Math.PI*2;
const clamp = (n:number) => Math.max(0,Math.min(1,n));
const ease = (t:number) => {const p=clamp(t);return p*p*(3-2*p);};
const lerp = (a:number,b:number,t:number) => a+(b-a)*t;
const hash = (text:string) => Array.from(text).reduce((n,c)=>(n*31+(c.codePointAt(0)||0))>>>0,7);

function tornEdge(pose:number) {
  const tooth=(index:number) => Math.round((1+Math.sin(index*2.2+pose*2.5))*9)/10;
  const edge = Array.from({length:17},(_,i)=>i*6.25);
  return 'polygon('+[
    ...edge.map((x,i)=>`${x}% ${tooth(i)}%`),
    ...edge.map((y,i)=>`${100-tooth(i+20)}% ${y}%`),
    ...edge.map((x,i)=>`${100-x}% ${100-tooth(i+40)}%`),
    ...edge.map((y,i)=>`${tooth(i+60)}% ${100-y}%`),
  ].join(',')+')';
}

const paperEdge = tornEdge(0);
const sketches = [
  /* Drop */ [[240,35],[291,99],[365,194],[390,270],[380,333],[337,389],[273,421],[205,421],[145,390],[100,336],[88,274],[114,196],[185,101]],
  /* Cloud */ [[219,111],[267,91],[318,107],[339,146],[366,151],[407,170],[432,218],[430,280],[407,319],[352,344],[113,344],[71,321],[48,283],[49,233],[76,188],[130,175],[155,128]],
  /* Leaf */ [[236,80],[330,69],[400,62],[390,160],[355,251],[311,319],[255,369],[180,395],[108,384],[101,331],[108,259],[138,182],[181,118]],
  /* Seed */ [[242,83],[310,105],[370,168],[393,241],[381,312],[340,367],[272,392],[200,382],[141,342],[104,282],[95,215],[112,161],[170,107]],
  /* Hill */ [[240,117],[267,132],[314,189],[345,225],[386,267],[418,312],[414,348],[381,372],[111,372],[62,358],[60,324],[91,281],[152,214],[197,149]],
  /* Star */ [[240,58],[275,171],[310,205],[423,240],[308,274],[274,308],[240,423],[206,308],[172,274],[58,240],[173,204],[207,169]],
  /* Wave */ [[244,111],[306,102],[367,117],[412,151],[423,189],[370,171],[325,186],[305,218],[331,252],[386,267],[422,251],[415,295],[384,339],[314,366],[228,361],[154,342],[83,315],[54,277],[75,241],[114,206],[158,169],[198,135]],
] satisfies Point[][];

function sampleOutline(outline:Point[]) {
  const ends = [0];
  outline.forEach(([x,y],i) => {
    const next=outline[(i+1)%outline.length];
    ends.push(ends[i]+Math.hypot(next[0]-x,next[1]-y));
  });
  let segment=0;
  return Array.from({length:84},(_,i):Point => {
    const distance=i*ends[ends.length-1]/84;
    while (distance>ends[segment+1]) segment++;
    const t=(distance-ends[segment])/(ends[segment+1]-ends[segment]);
    const [x,y]=outline[segment];
    const next=outline[(segment+1)%outline.length];
    return [lerp(x,next[0],t),lerp(y,next[1],t)];
  });
}

const outlines = sketches.map(sampleOutline);
const topics = [
  /giọt|mưa|drop|rain|雨|水滴/i, /mây|sương|cloud|mist|雲|云/i,
  /chiếc lá|tán lá|lá xanh|mầm|leaf|sprout|叶|芽/i, /hạt|quả|seed|fruit|豆|种/i,
  /núi|đồi|mountain|hill|山/i, /ánh sáng|ngôi sao|mặt trời|sun|star|光|星/i,
  /nước|biển|sóng|suối|water|sea|wave|河|海/i,
];
function shapeFor(text:string) {
  const match = topics.findIndex(pattern=>pattern.test(text));
  return match<0 ? hash(text)%outlines.length : match;
}

function pathBetween(from:number,to:number,t:number,phase:number) {
  const points=outlines[from].map(([x,y],i):Point=>{
    const next=outlines[to][i];
    const wave=i/outlines[from].length*tau;
    return [lerp(x,next[0],t)+3.2*Math.sin(wave*3+phase),lerp(y,next[1],t)+3.2*Math.cos(wave*4+phase)];
  });
  const middle=(a:Point,b:Point)=>`${((a[0]+b[0])/2).toFixed(1)},${((a[1]+b[1])/2).toFixed(1)}`;
  return 'M'+middle(points[points.length-1],points[0])+points.map(([x,y],i)=>
    `Q${x.toFixed(1)},${y.toFixed(1)} ${middle(points[i],points[(i+1)%points.length])}`).join('')+'Z';
}

function captionAt(text:string,progress:number) {
  const words=text.split(/\s+/).filter(Boolean);
  if (words.length<9) return text;
  const groups=Math.ceil(words.length/7);
  const i=Math.min(groups-1,Math.floor(progress*groups));
  return words.slice(i*7,i*7+7).join(' ');
}

const Texture:React.FC<{color:string}> = ({color}) =>
  <AbsoluteFill style={{opacity:.35,backgroundImage:`radial-gradient(${color}46 .7px,transparent 1.1px),radial-gradient(ellipse at 20% 22%,${color}32,transparent 70%)`,backgroundSize:'5px 6px, 100% 100%',pointerEvents:'none'}}/>;

const PaperLandscape:React.FC<{accent:string; phase:number; progress:number; ink:string}> = ({accent,phase,progress,ink}) =>
  <svg style={{display:'block',width:'100%',height:'100%'}} viewBox="0 0 520 345" preserveAspectRatio="xMidYMid slice">
    <rect width="520" height="345" fill="#dbc29a"/>
    <circle cx={420-progress*112} cy={68+16*Math.sin(phase)} r="42" fill="#f0d18b"/>
    {[0,1].map(i=><path key={i} d="M-42 20Q-34 4-20 9Q-16-11 4-9Q21-7 22 6Q44 3 50 21Z" fill="#eee1bd"
      transform={`translate(${107+136*i+95*progress} ${77-i*40})`}/>)}
    <path d="M-108 309L143 105L266 230L356 150L601 313V348H-108Z" fill={ink} opacity=".81" transform={`translate(${28-56*progress} 0)`}/>
    <path d="M-108 319Q43 255 131 262T310 260T601 241V348H-108Z" fill="#648c80" transform={`translate(${45-90*progress} ${6*Math.sin(phase)})`}/>
    <path d="M-118 343Q54 291 161 311T334 300T607 291V392H-118Z" fill={accent} transform={`translate(${90-180*progress} ${7*Math.sin(phase+1)})`}/>
    <path d="M-30 356Q51 317 191 338T518 316" fill="none" stroke="#f3d9a0" strokeWidth="4" opacity=".6" transform={`translate(${30-60*progress} 0)`}/>
  </svg>;

const PaperCollage:React.FC<{scene:Scene; ink:string; accent:string; progress:number; frame:number; fps:number}> = ({scene,ink,accent,progress,frame,fps}) => {
  const tick=Math.floor(frame/2)*2;
  const phase=tick/fps*tau;
  const entrance=clamp(tick/Math.max(1,Math.min(fps*.95,scene.durationFrames*.34)));
  const seed=hash(scene.headline);
  const direction=seed%2===0?1:-1;
  const tilt=direction*(3-6*progress)+.7*Math.sin(phase*.39);
  const stackIn=(delay:number) => 1-ease((entrance-delay)/(1-delay));
  const edge=tornEdge(Math.floor(tick/5)%3);
  return <div style={{position:'relative',width:'89%',height:'84%',transform:`rotate(${tilt}deg)`}}>
    <AbsoluteFill style={{inset:'8% -7% -6% 6%',height:'96%',width:'101%',clipPath:paperEdge,background:accent,
      transform:`translate(${direction*(110*stackIn(0)+21*Math.sin(phase*.28))}px,${-68*stackIn(0)}px) rotate(${7+4*progress}deg)`}}/>
    <AbsoluteFill style={{inset:'4% 0 -2% -4%',height:'96%',width:'100%',clipPath:paperEdge,background:'#b99d6d',
      transform:`translate(${-direction*(105*stackIn(.12)+15*Math.sin(phase*.30))}px,${82*stackIn(.12)}px) rotate(-5deg)`}}/>
    <AbsoluteFill style={{filter:'drop-shadow(0 17px 14px #22282157)',
      transform:`translate(${direction*(100*stackIn(.28)+22-44*progress)}px,${66*stackIn(.28)+7*Math.sin(phase*.33)}px)`}}>
      <AbsoluteFill style={{clipPath:edge,background:'#f7ead0',padding:'5% 5% 8%',boxSizing:'border-box'}}>
        <div style={{height:'100%',background:'#d4bc94',overflow:'hidden'}}>
          {scene.imageSrc
            ? <Img src={staticFile(scene.imageSrc)} alt="" style={{display:'block',width:'100%',height:'100%',objectFit:'contain',
              transform:`scale(${1+.055*progress}) translate(${direction*(6-12*progress)}px,${2*Math.sin(phase*.4)}px)`}}/>
            : <PaperLandscape accent={accent} ink={ink} phase={phase*.40} progress={progress}/>}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
    <div style={{position:'absolute',right:'10%',bottom:'-5%',width:'31%',height:'15%',background:'#f1d99b',clipPath:edge,
      opacity:.76,transform:`translateY(${45*stackIn(.38)+9*Math.sin(phase*.57)}px) rotate(${-8+6*progress}deg)`}}/>
  </div>;
};

const MorphHero:React.FC<{outline:string; colors:Colors; fluid:boolean; phase:number}> = ({outline,colors:[,primary,secondary],fluid,phase}) => {
  const graphicId=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const clip=graphicId+'morph-clip';
  const paint=graphicId+'morph-paint';
  return <svg width="100%" height="100%" viewBox="0 0 480 480" style={{overflow:'visible',filter:fluid?`drop-shadow(0 0 26px ${primary}51)`:undefined}}>
    <defs>
      <linearGradient id={paint} x1="14%" y1="15%" x2="82%" y2="92%">
        <stop offset="0" stopColor={primary}/><stop offset="1" stopColor={secondary}/>
      </linearGradient>
      <clipPath id={clip}><path d={outline}/></clipPath>
    </defs>
    <path d={outline} transform="translate(10 15)" fill={secondary} opacity={fluid?.31:.26}/>
    <path d={outline} fill={`url(#${paint})`} stroke={fluid?'#bdf4e7':'#546657'} strokeWidth={fluid?2.4:3}/>
    <g clipPath={`url(#${clip})`}>
      <ellipse cx={188+45*Math.sin(phase)} cy={183+29*Math.cos(phase)} rx="128" ry="105" fill="#fffbe5" opacity={fluid?.12:.09}/>
      <path d="M74 301Q180 137 374 198M95 321Q198 179 384 227" fill="none" stroke="#eff7df" strokeWidth={fluid?7:3}
        strokeLinecap="round" opacity={fluid?.42:.28} transform={`translate(${28*Math.sin(phase)} ${37*Math.cos(phase)})`}/>
    </g>
  </svg>;
};

const DepthBands:React.FC<{colors:Colors; fluid:boolean; phase:number; progress:number}> = ({colors:[base,primary,secondary],fluid,phase,progress}) =>
  <AbsoluteFill style={{overflow:'hidden',background:fluid?`radial-gradient(ellipse at 54% 45%, ${secondary} 0%,${base} 68%,#0b171d 100%)`:base}}>
    <svg width="100%" height="100%" viewBox="0 0 720 1280" preserveAspectRatio="xMidYMid slice" style={{overflow:'hidden'}}>
      {[0,1,2,3].map(i=><path key={i} d={`M-180 ${550+i*115}Q-5 ${460+i*98} 208 ${570+i*84}T508 ${590+i*72}T955 ${482+i*130}L955 1540H-180Z`}
        fill={i%2?secondary:primary} opacity={fluid?.1+i*.027:.08+i*.019}
        transform={`translate(${(i+1)*(42-84*progress)} ${(9+i*6)*Math.sin(phase+i)})`}/>)}
      {fluid&&Array.from({length:32},(_,i)=><circle key={i}
        cx={((i*97+23)%700)+13*Math.sin(phase+i)}
        cy={80+((i*139+1120-105*progress)%1120)} r={1+(i%3)*.65} fill="#c5ede0" opacity={.12+(i%4)*.08}/>)}
    </svg>
  </AbsoluteFill>;

export const VisualArts:React.FC<{
  kind:Kind;scene:Scene;colors:Colors;previousText:string;diorama?:React.ReactNode;
}> = ({kind,scene,colors,previousText,diorama}) => {
  const frame=useCurrentFrame();
  const {width,height,fps}=useVideoConfig();
  const [base,primary,accent]=colors;
  const wide=width>height;
  const fluid=kind==='morph-flow',story=kind==='morph-story',collage=kind==='paper-collage',paperStage=kind==='paper-diorama';
  const progress=clamp(frame/Math.max(1,scene.durationFrames-1));
  const phase=frame/fps*1.39;
  const entrance=ease(frame/Math.max(1,Math.min(19,scene.durationFrames*.32)));
  const glide=ease(progress);
  const titleColor=fluid?'#edfef2':'#252c2a';
  const caption=scene.body?captionAt(scene.body,progress):'';
  const destination=shapeFor(scene.headline);
  const initial=previousText?shapeFor(previousText):(destination+1)%outlines.length;
  const waypoint=(destination+1+hash(scene.headline)%(outlines.length-1))%outlines.length;
  const outline=initial===destination
    ? (progress<.50?pathBetween(initial,waypoint,ease(progress*2),phase):pathBetween(waypoint,destination,ease(progress*2-1),phase))
    : pathBetween(initial,destination,glide,phase);
  const heroWidth=wide?(paperStage?720:625):(paperStage?664:fluid?690:612);
  const heroHeight=wide?470:paperStage?650:fluid?660:570;
  const primaryArt=collage
    ? <PaperCollage scene={scene} ink={primary} accent={accent} progress={progress} frame={frame} fps={fps}/>
    : paperStage ? diorama
    : <div style={{width:'100%',height:'100%',position:'relative'}}>
        <div style={{position:'absolute',left:story&&scene.imageSrc?'31%':0,right:0,top:'-4%',bottom:'-4%',
          transform:`translate(${(story?38:47)*(1-2*glide)+9*Math.sin(phase)}px,${22*Math.sin(progress*Math.PI)+8*Math.cos(phase)}px)
            scale(${(fluid?1.20:1.01)+.14*glide}) rotate(${10-18*glide}deg)`}}>
          <MorphHero outline={outline} colors={colors} fluid={fluid} phase={phase}/>
        </div>
        {scene.imageSrc&&<div style={{position:'absolute',
          left:fluid?'31%':'2%',top:fluid?'28%':undefined,bottom:fluid?'28%':'7%',width:fluid?'38%':'48%',height:fluid?undefined:'65%',
          transform:`translate(${story?-52+84*glide:19-38*glide}px,${16*(1-entrance)+7*Math.sin(phase)}px) scale(${.95+.11*glide})`,
          ...(fluid?{borderRadius:'47%',overflow:'hidden',border:'2px solid #ddffee67'}:{filter:'drop-shadow(0 18px 16px #261b183e)'})}}>
          <Img src={staticFile(scene.imageSrc)} alt="" style={{width:'100%',height:'100%',objectFit:fluid?'cover':'contain',objectPosition:'bottom center'}}/>
        </div>}
      </div>;

  return <AbsoluteFill style={{backgroundColor:base,color:titleColor,overflow:'hidden',fontFamily:collage?'Georgia,serif':'system-ui,sans-serif'}}>
    {(fluid||story)&&<DepthBands colors={colors} fluid={fluid} phase={phase*.66} progress={progress}/>}
    <Texture color={fluid?primary:'#887457'}/>
    {collage&&<AbsoluteFill style={{height:'39%',top:'64%',width:'118%',left:'-9%',background:'#d2a37556',clipPath:paperEdge,
      transform:`translateX(${42-84*glide}px) rotate(${10-6*glide}deg)`}}/>}
    <div style={{position:'absolute',inset:wide?'7% 5%':'8% 5%',display:'flex',flexDirection:wide?'row':'column',alignItems:'center',
      justifyContent:'center',gap:wide?32:25}}>
      <div style={{width:wide?415:'100%',minWidth:0,zIndex:2,transform:`translateY(${12*(1-entrance)}px)`,
        textAlign:wide?'left':collage?'left':'center',order:wide?0:-1}}>
        <div style={{display:'inline-block',maxWidth:'100%',boxSizing:'border-box',padding:collage?'12px 20px':paperStage?'12px 18px':0,
          background:collage?'#f8ebd3':paperStage?'#faefdb':undefined,clipPath:collage?paperEdge:undefined,
          boxShadow:paperStage?'0 10px 16px #33251725':undefined,fontWeight:fluid?740:870,lineHeight:1.08,
          fontSize:wide?(scene.headline.length>42?47:60):(scene.headline.length>46?49:62),overflowWrap:'anywhere'}}>
          {scene.headline}
        </div>
        {wide&&caption&&<div style={{fontSize:25,lineHeight:1.38,marginTop:18,opacity:.94,overflowWrap:'anywhere'}}>{caption}</div>}
      </div>
      <div style={{width:heroWidth,height:heroHeight,flex:'0 0 auto',position:'relative',display:'grid',placeItems:'center',
        ...(paperStage?{overflow:'hidden',borderRadius:14,boxShadow:'0 14px 34px #2d27154a'}:{})}}>
        {primaryArt}
      </div>
      {!wide&&caption&&<div style={{maxWidth:'100%',zIndex:2,fontFamily:'system-ui',fontSize:29,display:'-webkit-box',
        WebkitLineClamp:2,WebkitBoxOrient:'vertical',overflow:'hidden',lineHeight:1.32,textAlign:'center',fontWeight:650,
        padding:'9px 15px',borderRadius:9,background:fluid?'#0c2529d7':paperStage?'#fcf0d8':'#fff7e5be'}}>{caption}</div>}
    </div>
  </AbsoluteFill>;
};
