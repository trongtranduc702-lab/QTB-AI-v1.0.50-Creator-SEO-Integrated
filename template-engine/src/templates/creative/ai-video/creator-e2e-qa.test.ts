import {describe,expect,it} from 'vitest';
import {CREATOR_E2E_TEST_PACK,runCreatorE2EScenario,runCreatorE2ETestPack} from './creator-e2e-qa';

describe('creator v2.70 end-to-end QA pack',()=>{
  it('keeps preview and edited timeline duration in sync for every scenario',()=>{
    for(const scenario of CREATOR_E2E_TEST_PACK){
      const result=runCreatorE2EScenario(scenario);
      expect(result.preview.totalFrames).toBe(result.timeline.clips.reduce((sum,clip)=>sum+Math.max(1,clip.durationFrames-clip.trimStartFrames-clip.trimEndFrames),0));
    }
  });
  it('produces no hard workflow/export errors in the built-in matrix',()=>{
    const report=runCreatorE2ETestPack();
    expect(report.errors).toEqual([]);
  });
});
