import React from 'react';
import {AbsoluteFill, Easing, Img, Sequence, useCurrentFrame, useVideoConfig, interpolate} from 'remotion';

export const PAPER_FPS = 30;
export const PAPER_MOTION_SECONDS = 10;
export type PaperScene = {durationFrames: number; motif: string; imageSrc?: string};
export type PaperCutProps = {scenes: PaperScene[]; orientation: '9:16' | '16:9'; fps?: 24 | 30};

const palettes = [
  ['#28434a','#375f60','#507471','#557c75','#ebd7ab','#a94f3d'],
  ['#6c3c37','#9e5140','#bf7553','#c98156','#f6d5a4','#436766'],
  ['#294241','#3e624c','#547653','#6e8b59','#efdfaf','#a35d46'],
  ['#33374f','#4c536d','#686987','#7c7a90','#f2dfb8','#a65344'],
];
const ease = Easing.inOut(Easing.cubic);

function Hero({motif, cream, accent}: {motif: string; cream: string; accent: string}) {
  switch (motif) {
    case 'coast': return <>
      <path d="M50 91q39-37 77-27t54 29q42 29 118 17v47H0v-52Z" fill="#243d45"/>
      <path d="M116 76l8-48h23l8 57Z" fill={cream}/>
      <path d="m120 54 30 3 3 14-36-6Z" fill={accent}/>
      <path d="M117 31h36l-4-13h-28Z M116 19h37L135 5Z" fill="#293c3a"/>
      <path d="M0 134q28-18 55-6t57 1q33-18 59-3t56 2q34-15 73-4v7q-42-7-69 6t-63-2q-24-13-55 2t-60 0q-27-12-53 5Z" fill={cream}/>
    </>;
    case 'space': return <>
      <circle cx="150" cy="76" r="55" fill={accent}/>
      <path d="M109 39q25-20 58-15l12 11-40 15-33 19Z" fill={cream} opacity=".78"/>
      <ellipse cx="150" cy="78" rx="96" ry="21" transform="rotate(-14 150 78)" fill="none" stroke={cream} strokeWidth="10"/>
      <path d="m263 28 4 9 10 3-10 4-4 9-4-9-10-4 10-3Z M43 108l4 8 8 3-8 4-4 8-4-8-8-4 8-3Z" fill={cream}/>
    </>;
    case 'tech': return <>
      <rect x="68" y="16" width="164" height="123" rx="15" fill="#243738"/>
      <rect x="75" y="19" width="151" height="111" rx="12" fill={cream}/>
      <rect x="86" y="31" width="129" height="83" rx="5" fill="#456762"/>
      <path d="M96 90h27l19-25 22 12 33-28v13l-32 27-21-12-16 21H96Z" fill={cream}/>
      <rect x="143" y="119" width="14" height="4" rx="2" fill={accent}/>
    </>;
    case 'city': return <>
      <path d="M32 136V75h44v61Zm49 0V31h49v105Zm54 0V94h39v42Zm44 0V49h58v87Zm63 0V83h35v53Z" fill={accent}/>
      <path d="M91 44h11v9H91zm19 0h11v9h-11zM91 62h11v9H91zm19 0h11v9h-11zM190 62h12v10h-12zm20 0h12v10h-12zM190 81h12v10h-12zm20 0h12v10h-12z" fill={cream}/>
      <path d="M16 135h270v9H16Z" fill={cream}/>
    </>;
    default: return <>
      <path d="M150 142q2-44-9-75l6-4q15 31 14 80Z" fill={cream}/>
      <path d="M151 105q-62-6-78-64 58-3 78 64Z" fill={accent}/>
      <path d="M152 93q5-61 68-78-5 64-68 78Z" fill="#749571"/>
      <path d="M145 91 92 52m65 26 45-45" fill="none" stroke={cream} strokeWidth="3" opacity=".7"/>
      <path d="M61 144q40-18 90-10t89 9l-9 7H69Z" fill={cream}/>
    </>;
  }
}

const PaperSceneView: React.FC<{scene: PaperScene; index: number}> = ({scene,index}) => {
  const frame = useCurrentFrame();
  const {width,height,fps} = useVideoConfig();
  const [base,far,mid,near,cream,accent] = palettes[index % palettes.length];
  const lightSpan = Math.min(scene.durationFrames - 1, PAPER_MOTION_SECONDS * fps);
  const lightProgress = Math.min(frame,lightSpan)/Math.max(1,lightSpan);
  const assemble = Math.max(1, Math.min(7 * fps, Math.floor(scene.durationFrames * .72)));
  const progress = (start: number, end: number) =>
    interpolate(frame, [assemble * start, assemble * end], [0,1], {
      extrapolateLeft:'clamp', extrapolateRight:'clamp', easing:ease,
    });
  const hero = progress(.36,.91);
  const paperBand = (start: number, color: string, path: string) => (
    <path d={path} fill={color} stroke={color} strokeWidth="1.2"
      transform={`translate(0 ${(1-progress(start,start+.32))*114})`}
      style={{filter:'drop-shadow(1px 3px 3px #17202280)'}}/>
  );
  const horizontal = width > height;
  const artWidth = Math.round(Math.min(width*.82,height*1.1));
  const artHeight = Math.round((horizontal? .63 : .75)*artWidth);
  const cutCount = 5;
  return (
    <AbsoluteFill style={{backgroundColor:base,overflow:'hidden'}}>
      <svg width={width} height={height} viewBox="0 0 300 300" preserveAspectRatio="none" aria-hidden="true">
        <rect width="300" height="300" fill={base}/>
        <ellipse cx="237" cy={54-(1-progress(.02,.34))*65} rx="26" ry={26*width/height} fill={cream} opacity=".9"
          style={{filter:'drop-shadow(2px 3px 3px #17202299)'}}/>
        {paperBand(.02,far,'M0 128Q70 67 148 111T300 99V300H0Z')}
        {paperBand(.21,mid,'M0 179q71-34 144-11t156-21v153H0Z')}
        {paperBand(.6,near,'M0 243q78-24 143-4t157-9v70H0Z')}
      </svg>
      <AbsoluteFill style={{display:'grid',placeItems:'center'}}>
        {scene.imageSrc ? <div style={{position:'relative', width:artWidth,height:artHeight}}>
          {Array.from({length:cutCount},(_,piece)=>{
            const left=Math.floor(piece*artWidth/cutCount);
            const right=Math.floor((piece+1)*artWidth/cutCount);
            const p=progress(.22+piece*.093,.52+piece*.113);
            return <div key={piece} style={{position:'absolute',left,top:1+piece%2*2,width:right-left,height:artHeight,
              opacity:p, transform:`translate(${(1-p)*(piece%2?-105:105)}px,${(1-p)*127}px)`,
              boxShadow:'1px 5px 2px #35271f,4px 11px 18px #19232183',overflow:'hidden',background:cream}}>
              <Img src={scene.imageSrc!} style={{position:'absolute',left:-left,top:0,width:artWidth,height:artHeight,objectFit:'cover'}}/>
            </div>;
          })}
        </div> :
        <svg width={artWidth} height={artHeight} viewBox="0 0 300 155"
          style={{opacity:hero,transform:`translateY(${(1-hero)*186}px)`,
            filter:'drop-shadow(3px 5px 1px #322921) drop-shadow(6px 13px 11px #1d22228c)'}}>
          <Hero motif={scene.motif} cream={cream} accent={accent}/>
        </svg>}
      </AbsoluteFill>
      <AbsoluteFill style={{pointerEvents:'none',opacity:.22,mixBlendMode:'soft-light',
        backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='170' height='170'%3E%3Cfilter id='paper'%3E%3CfeTurbulence seed='7' baseFrequency='.62' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23paper)'/%3E%3C/svg%3E")`}}/>
      <AbsoluteFill style={{pointerEvents:'none',background:`linear-gradient(${126+lightProgress*8}deg,#ffe9b81f,transparent 53%,#19161539)`}}/>
    </AbsoluteFill>
  );
};

export const PaperCut: React.FC<PaperCutProps> = ({scenes}) => {
  let start = 0;
  return <AbsoluteFill>{scenes.map((scene,index)=>{
    const from = start;
    start += scene.durationFrames;
    return <Sequence key={index} from={from} durationInFrames={scene.durationFrames}>
      <PaperSceneView scene={scene} index={index}/>
    </Sequence>;
  })}</AbsoluteFill>;
};
