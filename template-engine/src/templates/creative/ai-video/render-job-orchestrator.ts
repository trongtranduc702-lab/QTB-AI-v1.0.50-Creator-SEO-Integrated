export type RenderJobStatus = 'queued' | 'running' | 'retry-wait' | 'completed' | 'failed' | 'cancelled';
export type RenderJobKind = 'preview' | 'scene' | 'final' | 'batch';

export interface RenderJob {
  id: string;
  kind: RenderJobKind;
  status: RenderJobStatus;
  sceneIndexes: number[];
  progress: number;
  attempts: number;
  maxAttempts: number;
  createdAt: number;
  updatedAt: number;
  error?: string;
}

export interface RenderJobQueue {
  jobs: RenderJob[];
  concurrency: number;
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

export const createRenderJobQueue = (concurrency = 2): RenderJobQueue => ({jobs:[],concurrency:Math.max(1,Math.floor(concurrency))});

export const enqueueRenderJob = (queue: RenderJobQueue, input: Omit<RenderJob,'status'|'progress'|'attempts'|'createdAt'|'updatedAt'> & {createdAt?:number}): RenderJobQueue => {
  if (queue.jobs.some((job) => job.id === input.id)) return queue;
  const now = input.createdAt ?? Date.now();
  return {...queue,jobs:[...queue.jobs,{...input,status:'queued',progress:0,attempts:0,createdAt:now,updatedAt:now}]};
};

export const claimRunnableJobs = (queue: RenderJobQueue, now = Date.now()): RenderJobQueue => {
  const active = queue.jobs.filter((job) => job.status === 'running').length;
  let slots = Math.max(0, queue.concurrency - active);
  if (!slots) return queue;
  const jobs = queue.jobs.map((job) => {
    if (slots > 0 && (job.status === 'queued' || job.status === 'retry-wait')) {
      slots -= 1;
      return {...job,status:'running' as const,attempts:job.attempts + 1,updatedAt:now,error:undefined};
    }
    return job;
  });
  return {...queue,jobs};
};

export const updateRenderJobProgress = (queue: RenderJobQueue, id: string, progress: number, now = Date.now()): RenderJobQueue => ({
  ...queue,
  jobs:queue.jobs.map((job)=>job.id===id && job.status==='running' ? {...job,progress:clamp(progress),updatedAt:now} : job),
});

export const completeRenderJob = (queue: RenderJobQueue, id: string, now = Date.now()): RenderJobQueue => ({
  ...queue,
  jobs:queue.jobs.map((job)=>job.id===id ? {...job,status:'completed' as const,progress:1,updatedAt:now,error:undefined} : job),
});

export const failRenderJob = (queue: RenderJobQueue, id: string, error: string, now = Date.now()): RenderJobQueue => ({
  ...queue,
  jobs:queue.jobs.map((job)=>{
    if (job.id!==id) return job;
    const retryable = job.attempts < job.maxAttempts;
    return {...job,status:retryable?'retry-wait' as const:'failed' as const,updatedAt:now,error};
  }),
});

export const cancelRenderJob = (queue: RenderJobQueue, id: string, now = Date.now()): RenderJobQueue => ({
  ...queue,
  jobs:queue.jobs.map((job)=>job.id===id && job.status!=='completed' ? {...job,status:'cancelled' as const,updatedAt:now} : job),
});

export const renderQueueSummary = (queue: RenderJobQueue) => ({
  total: queue.jobs.length,
  queued: queue.jobs.filter((job)=>job.status==='queued'||job.status==='retry-wait').length,
  running: queue.jobs.filter((job)=>job.status==='running').length,
  failed: queue.jobs.filter((job)=>job.status==='failed').length,
  completed: queue.jobs.filter((job)=>job.status==='completed').length,
});
