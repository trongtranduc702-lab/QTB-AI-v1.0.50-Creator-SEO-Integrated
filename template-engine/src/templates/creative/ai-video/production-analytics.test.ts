import {describe,expect,it} from 'vitest';
import {buildProductionAnalytics} from './production-analytics';

describe('production analytics',()=>{
  it('prioritizes weak scenes and blocks final when critical',()=>{
    const report=buildProductionAnalytics({storyboard:{score:70,passed:false,issues:['x'],autoImproveCandidates:[0],sceneScores:[{sceneIndex:0,total:50,dimensions:{hook:45,'visual-variety':70,'media-relevance':80,'text-density':75,pacing:65,continuity:85},issues:['weak hook'],suggestions:['Use stronger opening.']}]},audioWarningCount:1,failedAssetCount:0});
    expect(report.readyForFinal).toBe(false);
    expect(report.scenePriorities[0].priority).toBe('critical');
    expect(report.topActions[0]).toContain('Scene 1');
  });
});
