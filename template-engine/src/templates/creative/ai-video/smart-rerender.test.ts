import {describe, expect, it} from 'vitest';
import {planSmartRerender} from './smart-rerender';

describe('smart rerender', () => {
  it('rerenders changed scene and transition neighbors only', () => {
    const prev = [0,1,2,3].map((sceneIndex) => ({sceneIndex, fingerprint: `a${sceneIndex}`}));
    const next = [{sceneIndex:0,fingerprint:'a0'},{sceneIndex:1,fingerprint:'b1'},{sceneIndex:2,fingerprint:'a2'},{sceneIndex:3,fingerprint:'a3'}];
    const plan = planSmartRerender(prev, next);
    expect(plan.renderSceneIndexes).toEqual([0,1,2]);
    expect(plan.reuseSceneIndexes).toEqual([3]);
  });
});
