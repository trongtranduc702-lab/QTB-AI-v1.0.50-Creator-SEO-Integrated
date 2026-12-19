import {describe, expect, it} from 'vitest';
import {buildPreviewPlayerModel, resolvePreviewCursor, seekFrameForScene, stepPreviewFrame} from './preview-player';

describe('real preview player',()=>{
  const model=buildPreviewPlayerModel([{index:0,durationFrames:30},{index:1,durationSeconds:2}],30);
  it('builds deterministic ranges',()=>{expect(model.totalFrames).toBe(90);expect(model.ranges[1].startFrame).toBe(30);});
  it('resolves scene local cursor',()=>{const c=resolvePreviewCursor(model,45);expect(c.sceneIndex).toBe(1);expect(c.sceneLocalFrame).toBe(15);});
  it('seeks and clamps',()=>{expect(seekFrameForScene(model,1,.5)).toBe(60);expect(stepPreviewFrame(model,89,5)).toBe(89);});
});
