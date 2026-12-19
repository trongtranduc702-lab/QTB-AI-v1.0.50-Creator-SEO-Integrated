import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it,vi} from 'vitest';
vi.mock('remotion',()=>({AbsoluteFill:({children,...props}:any)=><div {...props}>{children}</div>,Sequence:({children}:any)=><>{children}</>,Audio:()=>null,staticFile:(s:string)=>s}));
vi.mock('./TemplatePreview',()=>({ActualTemplateScene:()=> <div data-visual="yes"/>,renderInLayout:(_:string,node:any)=>node}));
vi.mock('./director/CameraDirector',()=>({CameraDirector:({children}:any)=><div data-extra-camera="yes">{children}</div>}));
vi.mock('./templates/templateLock',()=>({getTemplateLock:()=>({motionMode:'clean'}),lockedCameraMove:()=> 'push_in',lockedTransition:()=> 'fade'}));
vi.mock('./templates/templateContract',()=>({normalizeTemplateData:(_:any,d:any)=>d||{}}));
vi.mock('./templates/news/media-showcase/Layout',()=>({Layout:({children}:any)=><>{children}</>}));
import {TemplateVideo} from './TemplateVideo';
describe('server-baked Creator clips',()=>{
 const scene={headline:'A',mediaSrc:'video60-jobs/aaaaaaaaaaaaaaaaaaaa/scene-001.mp4',durationFrames:30};
 it('does not apply camera or scene-edge fade a second time',()=>{const html=renderToStaticMarkup(<TemplateVideo templateId="news/media-showcase" scenes={[{...scene,cameraBaked:true}]}/>);expect(html).toContain('data-visual');expect(html).not.toContain('data-extra-camera')});
 it('preserves camera director for ordinary unbaked template scenes',()=>{const html=renderToStaticMarkup(<TemplateVideo templateId="news/media-showcase" scenes={[scene]}/>);expect(html).toContain('data-extra-camera')});
});
