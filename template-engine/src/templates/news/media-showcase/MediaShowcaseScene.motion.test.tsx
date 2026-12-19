import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it,vi} from 'vitest';
vi.mock('./tokens',()=>({FONT_MAIN:'Arial',COLORS:{red:'#f00'}}));
vi.mock('@remotion/media',()=>({Video:()=> <div data-loop-video="yes"/>}));
vi.mock('remotion',()=>({AbsoluteFill:({children,style}:any)=><div style={style}>{children}</div>,Sequence:({children}:any)=><>{children}</>,Img:()=>null,OffthreadVideo:()=> <div data-bounded-video="yes"/>,staticFile:(s:string)=>s,useCurrentFrame:()=>0,useVideoConfig:()=>({fps:30}),interpolate:(_:any,__:any,out:any)=>out[0],Easing:{bezier:()=>()=>0}}));
import {MediaShowcaseScene} from './MediaShowcaseScene';
it('baked video has no redundant scene-edge fade or loop',()=>{
 const html=renderToStaticMarkup(<MediaShowcaseScene publisher="QTB" durationFrames={60} media={[{assetId:'one',asset:{id:'one',kind:'video',src:'video60-jobs/aaaaaaaaaaaaaaaaaaaa/scene-001.mp4',storage:'local',sourcePageUrl:'',sourceMediaUrl:'',credit:'',width:1080,height:1920}}]}/>);
 expect(html).toContain('opacity:1');expect(html).toContain('data-bounded-video');expect(html).not.toContain('data-loop-video');
});
