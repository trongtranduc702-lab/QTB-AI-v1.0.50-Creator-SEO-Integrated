import {describe,expect,it} from 'vitest';
import {planSubtitleCadence} from './subtitle-cadence';
import {planRenderCacheBudget} from './render-cache-plan';

describe('v2.72-v2.75 quality pack',()=>{
  it('keeps viral subtitle chunks compact',()=>{
    const plan=planSubtitleCadence({text:'Một câu subtitle viral cần ngắn gọn dễ đọc trên điện thoại',durationSec:3,preset:'viral'});
    expect(plan.chunkSize).toBeLessThanOrEqual(6);
    expect(plan.chunks.length).toBeGreaterThan(1);
  });
  it('rerenders dirty scene plus transition neighbors',()=>{
    const fingerprints=[0,1,2,3].map((sceneIndex)=>({sceneIndex,hash:`h${sceneIndex}`}));
    const plan=planRenderCacheBudget({fingerprints,changedSceneIndexes:[2],transitionOverlap:true,maxParallel:2});
    expect(plan.renderSceneIndexes).toEqual([1,2,3]);
    expect(plan.reuseSceneIndexes).toEqual([0]);
  });
});
