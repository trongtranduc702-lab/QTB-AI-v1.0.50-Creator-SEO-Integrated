import React from 'react';
import {VisualArts} from './VisualArts';
import {AbsoluteFill, Easing, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig, useDelayRender} from 'remotion';

export type SkillStyle = {
  effect: string;
  layout: string;
  colors: [string, string, string];
  scene3d?: string;
  visualArts?: React.ComponentProps<typeof VisualArts>['kind'];
  motionFrames?: number | null;
};

type SkillScene = {headline:string; body?:string; durationFrames:number; imageSrc?:string; frames3d?:{directory:string;lastFrame:number;extension?:'jpg'|'png'}};
export type CreatorSkillProps = {
  orientation:'9:16' | '16:9';
  style:SkillStyle;
  scenes:SkillScene[];
};

const pattern = (effect:string, color:string):string | undefined => {
  const ink=color+'32';
  if (['pixel','print','paper'].includes(effect)) return `radial-gradient(${ink} 1px,transparent 1.8px)`;
  if (['trace','diagram','iso','neon','assemble','split'].includes(effect)) return `linear-gradient(0deg,${ink} 1px,transparent 1px),linear-gradient(90deg,${ink} 1px,transparent 1px)`;
  if (effect==='film') return `repeating-linear-gradient(0deg,transparent 0 6px,${color}17 6px 7px)`;
  return undefined;
};

const Artwork:React.FC<{effect:string; colors:SkillStyle['colors']; progress:number}> = ({effect,colors,progress})=>{
  const [bg,primary,secondary]=colors;
  switch(effect) {
    case 'trace':
    case 'diagram':
      return <svg viewBox="0 0 440 310" width="100%" height="100%" aria-hidden>
        <path d="M57 233 Q133 55 210 155 T381 78" fill="none" stroke={secondary} strokeWidth={7} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1-progress}/>
        {[64,205,363].map((x,i)=><g key={x} transform={`translate(${x} ${[222,154,84][i]})`}><rect x={-28} y={-28} width={56} height={56} rx={effect==='trace'?26:8} fill={bg} stroke={primary} strokeWidth={4}/><circle r={7+6*progress} fill={primary}/></g>)}
      </svg>;
    case 'iso':
      return <svg viewBox="0 0 440 310" width="100%" height="100%" aria-hidden>
        {[0,1,2].map(i=><g key={i} transform={`translate(${i*106+30} ${105+i*28-resultLift(progress,i)})`}>
          <path d="M0 40L56 8L112 40L56 73Z" fill={primary}/><path d="M0 40L56 73L56 156L0 122Z" fill={secondary}/><path d="M112 40L56 73L56 156L112 122Z" fill={primary} opacity={.52}/>
        </g>)}
      </svg>;
    case 'pixel':
      return <svg viewBox="0 0 440 310" width="100%" height="100%" shapeRendering="crispEdges" aria-hidden>
        {Array.from({length:92},(_,i)=>{
          const x=(i*107)%390+20,y=(i*67)%264+24;
          const center=Math.abs(x-220)/1.55+Math.abs(y-153);
          return <rect key={i} x={x-x%12} y={y-y%12} width={center<92?22:9} height={center<92?22:9} fill={i%3===0?secondary:primary} opacity={center<92?(.45+progress*.55):.32}/>;
        })}
      </svg>;
    case 'ink':
    case 'liquid':
      return <svg viewBox="0 0 440 310" width="100%" height="100%" aria-hidden>
        {[0,1,2,3,4,5].map((i)=><ellipse key={i} cx={206+Math.cos(i*2.4)*66} cy={151+Math.sin(i*2.4)*49} rx={68+32*progress} ry={44+23*progress} fill={i%2?secondary:primary} opacity={effect==='ink'?.28:.58} transform={`rotate(${i*41} 220 150)`}/>)}
      </svg>;
    case 'paper':
    case 'print':
    case 'film':
      return <svg viewBox="0 0 440 310" width="100%" height="100%" aria-hidden>
        {[0,1,2].map(i=><g key={i} transform={`rotate(${(i-1)*13*progress} 220 155) translate(0 ${-12*i})`}>
          <rect x={95} y={82} width={250} height={162} rx={6} fill={i===2?bg:i===1?secondary:primary} stroke={primary} strokeWidth={3}/>
          {i===2&&<><circle cx={168} cy={140} r={25} fill={secondary}/><path d="M110 219L183 153L226 191L263 148L327 219Z" fill={primary}/></>}
        </g>)}
      </svg>;
    default:
      return <svg viewBox="0 0 440 310" width="100%" height="100%" aria-hidden>
        <g transform={`translate(220 155) rotate(${progress*21})`}>
          <circle r={118} fill="none" stroke={primary} opacity={.42} strokeWidth={3}/>
          <rect x={-72} y={-72} width={144} height={144} rx={effect==='glass'?45:12} transform="rotate(45)" fill={primary+'50'} stroke={primary} strokeWidth={3}/>
          <circle cx={82} cy={-82} r={23} fill={secondary}/>
          <circle cx={-75} cy={76} r={12} fill={secondary}/>
        </g>
      </svg>;
  }
};

function resultLift(progress:number,index:number) {return (1-progress)*(index+1)*16;}

const SkillScene3D:React.FC<{
  mode:string; colors:SkillStyle['colors']; imageSrc?:string;
  width:number; height:number; progress:number;
}> = ({mode,colors,imageSrc,width,height,progress})=>{
  const canvas=React.useRef<HTMLCanvasElement>(null);
  type Stage={draw(progress:number):void;dispose():void};
  const stage=React.useRef<Stage|null>(null);
  const time=React.useRef(progress);
  const {delayRender,continueRender,cancelRender}=useDelayRender();

  React.useLayoutEffect(()=>{
    time.current=progress;
    stage.current?.draw(progress);
  },[progress]);

  React.useEffect(()=>{
    let live=true;
    const handle=delayRender('Đang dựng cảnh 3D');
    const target=canvas.current;
    if(!target){continueRender(handle);return;}
    import('./CreatorSkillThree.mjs')
      .then(({createSkillStage})=>createSkillStage({
        canvas:target,width,height,mode,colors,imageUrl:imageSrc?staticFile(imageSrc):undefined,
      }))
      .then(result=>{
        if(!live){result.dispose();return;}
        stage.current=result;
        result.draw(time.current);
        continueRender(handle);
      })
      .catch(error=>{if(live)cancelRender(error)});
    return ()=>{
      live=false;
      stage.current?.dispose();
      stage.current=null;
      continueRender(handle);
    };
  },[mode,colors,imageSrc,width,height,delayRender,continueRender,cancelRender]);

  return <canvas ref={canvas} width={width} height={height} style={{width:'100%',height:'100%',display:'block'}}/>;
};

const SkillSceneVisual:React.FC<{scene:SkillScene; style:SkillStyle;previousText:string}> = ({scene,style:{effect,layout,colors,scene3d,visualArts},previousText})=>{
  const frame=useCurrentFrame();
  const {width,height}=useVideoConfig();
  const wide=width>height;
  const [background,primary,secondary]=colors;
  const hex=background.slice(1).match(/../g) || [];
  const light=hex.reduce((sum,x,i)=>sum+parseInt(x,16)*[.299,.587,.114][i],0)>125;
  const textColor=light?'#1c2029':'#f7f5f3';
  const arrival=Math.max(4,Math.min(22,Math.floor(scene.durationFrames*.45)));
  const progress=interpolate(frame,[0,arrival],[0,1],{extrapolateRight:'clamp',easing:Easing.out(Easing.cubic)});
  const orbitProgress=interpolate(frame,[0,Math.max(1,Math.min(54,scene.durationFrames-1))],[0,1],{extrapolateRight:'clamp',easing:Easing.inOut(Easing.sin)});
  const drift=interpolate(frame,[0,45],[0,1],{extrapolateRight:'clamp',easing:Easing.inOut(Easing.sin)});
  const patternLayer=pattern(effect,primary);
  const hero=effect!=='type';
  const sideBySide=wide&&hero;
  const product=layout==='product';
  const journal=layout==='journal';
  const heading=scene.headline;
  const detail=scene.body || '';
  const mediaWidth=sideBySide?(product?660:575):Math.round(width*(journal?.84:.89));
  const mediaHeight=wide?(product?470:500):Math.round(height*(product?.49:journal?.39:.43));
  const photoScale=effect==='zoom'?1.12-.12*progress:1+.022*drift;
  const photoTransforms:Record<string,string>={
    flip:`perspective(1050px) rotateY(${(1-progress)*58}deg)`,
    depth:`translateX(${(1-progress)*32}px) scale(${photoScale})`,
    assemble:`translateY(${(1-progress)*34}px) scale(${.94+.06*progress})`,
  };
  if(visualArts){
    const dioramaWidth=wide?720:664,dioramaHeight=wide?470:650;
    const stage=scene.frames3d
      ? <Img src={staticFile(scene.frames3d.directory+'/'+String(Math.min(frame,scene.frames3d.lastFrame)).padStart(3,'0')+'.'+(scene.frames3d.extension||'png'))}
          style={{width:'100%',height:'100%',display:'block'}}/>
      : scene3d ? <SkillScene3D mode={scene3d} colors={colors} imageSrc={scene.imageSrc}
          width={dioramaWidth} height={dioramaHeight}
          progress={interpolate(frame,[0,Math.max(1,scene.durationFrames-1)],[0,1],{extrapolateRight:'clamp',easing:Easing.inOut(Easing.sin)})}/> : undefined;
    return <VisualArts kind={visualArts} scene={scene} colors={colors} previousText={previousText} diorama={stage}/>;
  }
  return <AbsoluteFill style={{backgroundColor:background,color:textColor,fontFamily:effect==='pixel'?'ui-monospace, monospace':journal?'Georgia, serif':'system-ui, sans-serif',overflow:'hidden'}}>
    <AbsoluteFill style={{backgroundImage:patternLayer||`radial-gradient(ellipse at 18% 18%,${primary}35,transparent 54%),radial-gradient(ellipse at 83% 70%,${secondary}2c,transparent 58%)`,backgroundSize:effect==='pixel'?'18px 18px':effect==='print'?'8px 8px':'44px 44px',backgroundRepeat:patternLayer?'repeat':'no-repeat',...(patternLayer?{}:{backgroundSize:'100% 100%'})}}/>
    <AbsoluteFill style={{inset:wide?55:42,width:wide?width-110:width-84,height:wide?height-110:height-84,border:`1px solid ${primary}66`,borderRadius:journal?0:18}}/>
    <AbsoluteFill style={{display:'flex',flexDirection:sideBySide?'row':'column',alignItems:'center',justifyContent:'center',gap:wide?55:journal?42:55,padding:wide?'58px 76px':'82px 50px'}}>
      {hero && <div style={{width:mediaWidth,height:mediaHeight,position:'relative',flex:'0 0 auto',order:journal&&!wide?2:0}}>
        {effect==='orbit' && <div style={{position:'absolute',inset:'4% 12%',border:`3px dashed ${secondary}`,borderRadius:'50%',transform:`rotate(${drift*32-16}deg) scale(1.16)`,opacity:.68}}/>}
        {['assemble','depth','paper','print','flip'].includes(effect)&&[1,2].map(i=><div key={i} style={{position:'absolute',inset:18,border:`2px solid ${i===1?primary:secondary}`,backgroundColor:background,borderRadius:product?28:12,transform:`translate(${(i===1?-1:1)*(1-progress*.55)*30}px,${20*i}px) rotate(${(i===1?-1:1)*4}deg)`}}/>)}
        <div style={{position:'absolute',inset:effect==='orbit'?26:0,overflow:'hidden',background:`linear-gradient(145deg,${primary}2c,${background})`,border:`2px solid ${primary}8c`,borderRadius:product?30:journal?4:16,boxShadow:`0 18px 50px ${light?'#12102029':primary+'28'}`,transform:photoTransforms[effect]}}>
          {scene.frames3d ? <Img src={staticFile(scene.frames3d.directory+'/'+String(Math.min(frame,scene.frames3d.lastFrame)).padStart(3,'0')+'.png')}
            style={{width:'100%',height:'100%',display:'block'}}/> : scene3d ? <SkillScene3D mode={scene3d} colors={colors} imageSrc={scene.imageSrc}
            width={mediaWidth} height={mediaHeight} progress={orbitProgress}/> : scene.imageSrc ? <Img src={staticFile(scene.imageSrc)} style={{width:'100%',height:'100%',objectFit:'contain',display:'block',padding:product?24:12,transform:`scale(${photoScale})`}}/> : <Artwork effect={effect} colors={colors} progress={progress}/>}
          {effect==='wipe'&&<div style={{position:'absolute',top:0,bottom:0,left:`${10+84*progress}%`,width:3,background:secondary,boxShadow:`0 0 34px 12px ${secondary}88`}}/>}
        </div>
      </div>}
      <div style={{width:sideBySide?490:'100%',minWidth:0,alignSelf:sideBySide?'center':'auto',textAlign:layout==='center'||!hero?'center':'left',order:1}}>
        <div style={{height:5,width:76+42*progress,borderRadius:9,background:secondary,margin:layout==='center'||!hero?'0 auto 26px':'0 0 26px'}}/>
        <div style={{fontSize:wide?(heading.length>44?48:62):(heading.length>44?52:67),fontWeight:850,lineHeight:1.08,overflowWrap:'anywhere',letterSpacing:effect==='type'?'.02em':'-.023em',transform:`translateY(${(1-progress)*11}px)`}}>{heading}</div>
        {detail&&<div style={{marginTop:23,fontSize:wide?28:31,fontWeight:540,lineHeight:1.32,opacity:.89,overflowWrap:'anywhere',display:'-webkit-box',WebkitLineClamp:4,WebkitBoxOrient:'vertical',overflow:'hidden'}}>{detail}</div>}
      </div>
    </AbsoluteFill>
  </AbsoluteFill>;
};

export const CreatorSkill:React.FC<CreatorSkillProps> = ({scenes,style})=>{
  let start=0;
  return <AbsoluteFill>{scenes.map((scene,index)=>{
    const from=start;
    start+=scene.durationFrames;
    return <Sequence key={index} from={from} durationInFrames={scene.durationFrames} premountFor={8}>
      <SkillSceneVisual scene={scene} style={style} previousText={scenes[index-1]?.headline||""}/>
    </Sequence>;
  })}</AbsoluteFill>;
};
