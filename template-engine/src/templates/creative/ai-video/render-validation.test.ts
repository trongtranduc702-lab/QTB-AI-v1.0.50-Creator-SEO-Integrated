import {describe,expect,it} from 'vitest';
import {buildAiVideoProductionPlan} from './production-plan';
import {createTimelineState} from './timeline-editor';
import {validateCreatorRender} from './render-validation';

const plan=buildAiVideoProductionPlan(['Hook thật nhanh trong ba giây đầu.','Đây là scene giải thích tiếp theo.']);
const timeline=createTimelineState(plan.scenes.map((scene)=>({sceneIndex:scene.index,durationFrames:90})),30);

describe('v2.71 render validation',()=>{
  it('keeps preview/render timing aligned',()=>{
    const report=validateCreatorRender({plan,timeline,exportPreset:'tiktok'});
    expect(report.metadata.durationSec).toBe(6);
    expect(report.metadata.targetFrames).toBe(180);
    expect(report.findings.some((x)=>x.id==='preview-render-frame-drift')).toBe(false);
  });
  it('retimes 60fps export without changing seconds',()=>{
    const report=validateCreatorRender({plan,timeline,exportPreset:'master'});
    expect(report.metadata.targetFps).toBe(60);
    expect(report.metadata.targetFrames).toBe(360);
    expect(report.findings.some((x)=>x.id==='fps-retime-required')).toBe(true);
  });
});
