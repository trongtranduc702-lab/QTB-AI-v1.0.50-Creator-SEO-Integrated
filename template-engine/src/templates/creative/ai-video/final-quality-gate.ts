import type {AiVideoProductionPlan} from './production-plan';
import type {TimelineState} from './timeline-editor';
import type {ExportPresetId} from './export-presets';
import {validateCreatorRender, type RenderValidationFinding} from './render-validation';
import {mediaSequenceDiversityScore, assessMediaQuality} from './media-quality';
import {planAudioMastering} from './audio-mastering';
import {planSubtitleCadence} from './subtitle-cadence';

export interface FinalQualityGateInput {
  plan: AiVideoProductionPlan;
  timeline: TimelineState;
  exportPreset: ExportPresetId;
  subtitleTexts?: ReadonlyMap<number,string>;
}

export interface FinalQualityGateReport {
  ready: boolean;
  score: number;
  renderScore: number;
  mediaDiversityScore: number;
  subtitleWarnings: string[];
  audioWarnings: string[];
  renderFindings: RenderValidationFinding[];
  actions: string[];
}

export const buildFinalQualityGate=(input:FinalQualityGateInput):FinalQualityGateReport=>{
  const render=validateCreatorRender({plan:input.plan,timeline:input.timeline,exportPreset:input.exportPreset});
  const mediaDiversity=mediaSequenceDiversityScore(input.plan.media);
  const subtitleWarnings:string[]=[];
  for(const scene of input.plan.scenes){
    const text=input.subtitleTexts?.get(scene.index)??scene.narration;
    const clip=input.timeline.clips.find((item)=>item.sceneIndex===scene.index);
    const duration=clip?Math.max(1,clip.durationFrames-clip.trimStartFrames-clip.trimEndFrames)/Math.max(1,input.timeline.fps):3;
    const cadence=planSubtitleCadence({text,durationSec:duration,preset:input.plan.studio.basePreset});
    cadence.warnings.forEach((warning)=>subtitleWarnings.push(`Scene ${scene.index+1}: ${warning}`));
  }
  const audio=planAudioMastering({plan:input.plan.audio});
  const mediaQualityPenalty=input.plan.media.reduce((sum,item)=>{
    if(!item.candidate) return sum+3;
    const scene=input.plan.scenes.find((s)=>s.index===item.sceneIndex);
    if(!scene) return sum;
    const assessment=assessMediaQuality(scene,item.candidate);
    return sum+(assessment.scoreDelta<0?Math.min(6,Math.abs(assessment.scoreDelta)/4):0);
  },0);
  const score=Math.max(0,Math.round(render.score*.62+mediaDiversity*.18+Math.max(0,100-subtitleWarnings.length*7)*.1+Math.max(0,100-audio.warnings.length*10)*.1-mediaQualityPenalty));
  const actions:string[]=[];
  for(const finding of render.findings.filter((f)=>f.severity!=='info').slice(0,4)) actions.push(finding.suggestion??finding.message);
  subtitleWarnings.slice(0,2).forEach((warning)=>actions.push(warning));
  audio.warnings.slice(0,1).forEach((warning)=>actions.push(warning));
  if(mediaDiversity<70) actions.push('Tăng variety B-roll/media giữa các scene trước Final export.');
  const ready=render.passed && score>=82 && subtitleWarnings.length===0 && audio.warnings.length<=1;
  return {ready,score,renderScore:render.score,mediaDiversityScore:mediaDiversity,subtitleWarnings,audioWarnings:audio.warnings,renderFindings:render.findings,actions:[...new Set(actions)]};
};
