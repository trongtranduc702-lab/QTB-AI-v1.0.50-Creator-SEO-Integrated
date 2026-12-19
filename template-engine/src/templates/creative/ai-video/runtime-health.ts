import type {ProviderRuntimeConfig} from './provider-runtime';
import {providerHealth} from './provider-runtime';

export interface CreatorRuntimeHealth {
  score:number;
  ready:boolean;
  checks:Array<{id:string;ok:boolean;detail:string}>;
}

export const buildCreatorRuntimeHealth=(input:{providers:ProviderRuntimeConfig;storageReady:boolean;workerReady:boolean}):CreatorRuntimeHealth=>{
  const p=providerHealth(input.providers);
  const checks=[
    ...p.map(item=>({id:item.provider,ok:item.configured,detail:item.detail})),
    {id:'storage',ok:input.storageReady,detail:input.storageReady?'Project storage ready':'Project storage unavailable'},
    {id:'worker',ok:input.workerReady,detail:input.workerReady?'Render worker ready':'Render worker unavailable'},
  ];
  const score=Math.round((checks.filter(c=>c.ok).length/checks.length)*100);
  return {score,ready:checks.every(c=>c.ok),checks};
};
