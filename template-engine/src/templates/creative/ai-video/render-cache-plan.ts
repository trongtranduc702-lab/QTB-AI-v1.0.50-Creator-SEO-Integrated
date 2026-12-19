import type {SceneRenderFingerprint} from './smart-rerender';

export interface RenderCacheBudgetInput {
  fingerprints: readonly SceneRenderFingerprint[];
  changedSceneIndexes: readonly number[];
  transitionOverlap?: boolean;
  maxParallel?: number;
}

export interface RenderCacheBudgetPlan {
  renderSceneIndexes: number[];
  reuseSceneIndexes: number[];
  batches: number[][];
  estimatedReuseRatio: number;
  maxParallel: number;
}

const unique=(items:number[])=>[...new Set(items)].sort((a,b)=>a-b);

export const planRenderCacheBudget=(input:RenderCacheBudgetInput):RenderCacheBudgetPlan=>{
  const all=input.fingerprints.map((item)=>item.sceneIndex);
  const dirty=new Set(input.changedSceneIndexes);
  if(input.transitionOverlap!==false){
    for(const index of input.changedSceneIndexes){dirty.add(index-1);dirty.add(index+1);}
  }
  const render=unique(all.filter((index)=>dirty.has(index)));
  const reuse=all.filter((index)=>!dirty.has(index));
  const maxParallel=Math.max(1,Math.min(8,input.maxParallel??2));
  const batches:number[][]=[];
  for(let i=0;i<render.length;i+=maxParallel)batches.push(render.slice(i,i+maxParallel));
  return {renderSceneIndexes:render,reuseSceneIndexes:reuse,batches,estimatedReuseRatio:all.length?reuse.length/all.length:0,maxParallel};
};
