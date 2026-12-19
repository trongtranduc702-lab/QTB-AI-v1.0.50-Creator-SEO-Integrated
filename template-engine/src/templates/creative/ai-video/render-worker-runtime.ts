export interface RenderWorkerRequest {
  jobId: string;
  compositionId: string;
  outputPath: string;
  inputPropsPath?: string;
  codec?: 'h264' | 'h265' | 'vp8' | 'vp9' | 'prores';
  concurrency?: number;
}

export interface RenderWorkerCommand {
  command: string;
  args: string[];
}

const safeId=/^[A-Za-z0-9_.-]+$/;
const safeOutput=(value:string)=>Boolean(value) && !value.includes('\0') && !value.startsWith('-');

export const buildRemotionRenderCommand = (request:RenderWorkerRequest):RenderWorkerCommand => {
  if(!safeId.test(request.compositionId)) throw new Error('Invalid compositionId');
  if(!safeId.test(request.jobId)) throw new Error('Invalid jobId');
  if(!safeOutput(request.outputPath)) throw new Error('Invalid outputPath');
  const args=['remotion','render','src/Root.tsx',request.compositionId,request.outputPath,'--codec',request.codec ?? 'h264'];
  if(request.inputPropsPath){ if(!safeOutput(request.inputPropsPath)) throw new Error('Invalid inputPropsPath'); args.push('--props',request.inputPropsPath); }
  if(request.concurrency){ args.push('--concurrency',String(Math.max(1,Math.min(16,Math.floor(request.concurrency))))); }
  return {command:'npx',args};
};

export const renderWorkerBackoffMs=(attempt:number)=>Math.min(60000,1000*Math.pow(2,Math.max(0,attempt-1)));
