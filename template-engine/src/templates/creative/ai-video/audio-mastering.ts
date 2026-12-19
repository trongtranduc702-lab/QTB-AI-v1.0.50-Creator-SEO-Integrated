import type {SceneAudioDirection} from './audio-director';

export interface AudioMasteringInput {
  plan: readonly SceneAudioDirection[];
  targetIntegratedLufs?: number;
  truePeakDbtp?: number;
}

export interface AudioMasteringPlan {
  targetIntegratedLufs: number;
  truePeakDbtp: number;
  voiceTargetDb: number;
  musicCeilingDb: number;
  sfxCeilingDb: number;
  limiterEnabled: boolean;
  warnings: string[];
}

export const planAudioMastering=(input:AudioMasteringInput):AudioMasteringPlan=>{
  const target=input.targetIntegratedLufs??-14;
  const peak=input.truePeakDbtp??-1;
  const warnings:string[]=[];
  const loudMusic=input.plan.filter((item)=>item.targetMusicDb>-16).length;
  const stacked=input.plan.filter((item)=>item.sfx!=='none' && item.voiceDuckDb>-8).length;
  if(loudMusic>Math.max(1,Math.floor(input.plan.length*.45))) warnings.push('Nhiều scene để music khá lớn; final mix có thể làm voice mệt tai.');
  if(stacked>=3) warnings.push('SFX xuất hiện dày trong lúc ducking voice thấp; nên giảm cue hoặc hạ SFX.');
  return {targetIntegratedLufs:target,truePeakDbtp:peak,voiceTargetDb:-6,musicCeilingDb:-16,sfxCeilingDb:-12,limiterEnabled:true,warnings};
};
