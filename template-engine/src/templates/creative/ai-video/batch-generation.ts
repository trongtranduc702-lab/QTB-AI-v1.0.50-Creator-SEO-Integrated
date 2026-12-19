import type {AiVideoStylePreset} from './types';
import type {ExportPresetId} from './export-presets';

export type BatchJobStatus='queued'|'running'|'completed'|'failed'|'cancelled';
export interface BatchJobInput {sourceId:string; title:string; style:AiVideoStylePreset; exportPreset:ExportPresetId; variant?:string; templateId?:string}
export interface BatchJob extends BatchJobInput {id:string; status:BatchJobStatus; progress:number; attempts:number; createdAt:number; startedAt?:number; finishedAt?:number; error?:string; outputUrl?:string}
export interface BatchQueueState {jobs:BatchJob[]; concurrency:number}

const idFor=(t:number,i:number)=>`batch-${t}-${i}`;
export const createBatchQueue=(inputs:BatchJobInput[],createdAt=Date.now(),concurrency=2):BatchQueueState=>({
  concurrency:Math.max(1,Math.min(8,Math.floor(concurrency))),
  jobs:inputs.map((input,index)=>({...input,id:idFor(createdAt,index),status:'queued',progress:0,attempts:0,createdAt})),
});
export const activeBatchJobs=(state:BatchQueueState)=>state.jobs.filter((j)=>j.status==='running');
export const nextBatchJobs=(state:BatchQueueState)=>{
  const slots=Math.max(0,state.concurrency-activeBatchJobs(state).length);
  return state.jobs.filter((j)=>j.status==='queued').slice(0,slots);
};
export const markBatchRunning=(state:BatchQueueState,id:string,startedAt=Date.now()):BatchQueueState=>({...state,jobs:state.jobs.map((j)=>j.id===id?{...j,status:'running',attempts:j.attempts+1,startedAt,progress:Math.max(j.progress,1),error:undefined}:j)});
export const updateBatchProgress=(state:BatchQueueState,id:string,progress:number):BatchQueueState=>({...state,jobs:state.jobs.map((j)=>j.id===id&&j.status==='running'?{...j,progress:Math.max(1,Math.min(99,Math.round(progress)))}:j)});
export const completeBatchJob=(state:BatchQueueState,id:string,outputUrl?:string,finishedAt=Date.now()):BatchQueueState=>({...state,jobs:state.jobs.map((j)=>j.id===id?{...j,status:'completed',progress:100,finishedAt,outputUrl,error:undefined}:j)});
export const failBatchJob=(state:BatchQueueState,id:string,error:string,finishedAt=Date.now()):BatchQueueState=>({...state,jobs:state.jobs.map((j)=>j.id===id?{...j,status:'failed',finishedAt,error,progress:Math.min(j.progress,99)}:j)});
export const retryBatchJob=(state:BatchQueueState,id:string,maxAttempts=3):BatchQueueState=>({...state,jobs:state.jobs.map((j)=>j.id===id&&j.status==='failed'&&j.attempts<maxAttempts?{...j,status:'queued',progress:0,error:undefined,startedAt:undefined,finishedAt:undefined}:j)});
export const cancelBatchJob=(state:BatchQueueState,id:string,finishedAt=Date.now()):BatchQueueState=>({...state,jobs:state.jobs.map((j)=>j.id===id&&(j.status==='queued'||j.status==='running')?{...j,status:'cancelled',finishedAt}:j)});
export const batchSummary=(state:BatchQueueState)=>{
 const counts:Record<BatchJobStatus,number>={queued:0,running:0,completed:0,failed:0,cancelled:0}; state.jobs.forEach((j)=>counts[j.status]++);
 const done=counts.completed+counts.failed+counts.cancelled; return {total:state.jobs.length,...counts,progress:state.jobs.length?Math.round(state.jobs.reduce((s,j)=>s+j.progress,0)/state.jobs.length):0,settled:done===state.jobs.length};
};
export const buildStyleVariants=(sourceId:string,title:string,styles:AiVideoStylePreset[],exportPreset:ExportPresetId):BatchJobInput[]=>styles.map((style)=>({sourceId,title:`${title} · ${style}`,style,exportPreset,variant:style}));
