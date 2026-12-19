import type {AiComposedScene} from './scene-composer';
import type {AiMediaCandidate, AiMediaSelection} from './media-intelligence';

export interface MediaQualityContext {
  canvasWidth?: number;
  canvasHeight?: number;
  recentKinds?: readonly AiMediaCandidate['kind'][];
  recentIds?: readonly string[];
}

export interface MediaQualityAssessment {
  candidateId: string;
  scoreDelta: number;
  aspectScore: number;
  sourceScore: number;
  textSafetyScore: number;
  diversityScore: number;
  reasons: string[];
}

const clamp = (value:number,min:number,max:number)=>Math.max(min,Math.min(max,value));

const aspectScore = (candidate:AiMediaCandidate, width:number, height:number) => {
  if(!candidate.width || !candidate.height) return 0;
  const canvasRatio=width/height;
  const assetRatio=candidate.width/candidate.height;
  const mismatch=Math.abs(Math.log(assetRatio/canvasRatio));
  if(mismatch<0.18) return 10;
  if(mismatch<0.45) return 5;
  if(mismatch<0.8) return 0;
  return -8;
};

const sourceTrustScore=(candidate:AiMediaCandidate)=>{
  const source=(candidate.sourceLabel??'').toLocaleLowerCase('vi');
  if(/source|upload|user|article|original|official/.test(source)) return 9;
  if(/generated|ai|stock/.test(source)) return 1;
  return 3;
};

const textSafetyScore=(scene:AiComposedScene,candidate:AiMediaCandidate)=>{
  const structured=['browser','phone','chart','diagram'].includes(candidate.kind);
  if(structured && candidate.hasText) return 8;
  if(structured && !candidate.hasText) return -5;
  if(scene.archetype==='kinetic-text' && candidate.hasText) return -6;
  return 0;
};

export const assessMediaQuality=(scene:AiComposedScene,candidate:AiMediaCandidate,context:MediaQualityContext={}):MediaQualityAssessment=>{
  const width=context.canvasWidth??1080;
  const height=context.canvasHeight??1920;
  const recentKinds=context.recentKinds??[];
  const recentIds=context.recentIds??[];
  const a=aspectScore(candidate,width,height);
  const s=sourceTrustScore(candidate);
  const t=textSafetyScore(scene,candidate);
  let d=0;
  if(recentIds.includes(candidate.id)) d-=10;
  if(recentKinds.length>=2 && recentKinds.slice(-2).every((kind)=>kind===candidate.kind)) d-=7;
  if(recentKinds.length && recentKinds[recentKinds.length-1]!==candidate.kind) d+=3;
  const reasons:string[]=[];
  if(a>=5) reasons.push('aspect gần với canvas export');
  if(a<0) reasons.push('aspect lệch mạnh, dễ crop xấu');
  if(s>=8) reasons.push('ưu tiên media từ source/original');
  if(t<0) reasons.push('media có chữ dễ cạnh tranh với headline/subtitle');
  if(d<0) reasons.push('phạt lặp asset/kind gần nhau');
  if(d>0) reasons.push('tăng variety so với scene trước');
  return {candidateId:candidate.id,scoreDelta:clamp(a+s+t+d,-30,30),aspectScore:a,sourceScore:s,textSafetyScore:t,diversityScore:d,reasons};
};

export const mediaSequenceDiversityScore=(selections:readonly AiMediaSelection[])=>{
  const ids=selections.map((item)=>item.candidate?.id).filter(Boolean) as string[];
  if(!ids.length) return 100;
  const distinct=new Set(ids).size;
  let backToBack=0;
  for(let i=1;i<ids.length;i++) if(ids[i]===ids[i-1]) backToBack++;
  return clamp(Math.round((distinct/ids.length)*100-backToBack*18),0,100);
};
