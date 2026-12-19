import type {AiVideoStylePreset} from './types';

export interface SubtitleCadenceInput {
  text: string;
  durationSec: number;
  preset: AiVideoStylePreset;
  maxLines?: number;
}

export interface SubtitleCadencePlan {
  wordsPerSecond: number;
  chunkSize: number;
  chunks: string[];
  maxLines: number;
  emphasisBudget: number;
  warnings: string[];
}

const words=(text:string)=>text.trim().split(/\s+/).filter(Boolean);
const chunksOf=(items:string[],size:number)=>{const out:string[]=[];for(let i=0;i<items.length;i+=size)out.push(items.slice(i,i+size).join(' '));return out;};

export const planSubtitleCadence=(input:SubtitleCadenceInput):SubtitleCadencePlan=>{
  const list=words(input.text);
  const duration=Math.max(.25,input.durationSec);
  const wps=list.length/duration;
  const base=input.preset==='viral'?5:input.preset==='cinematic'?7:6;
  const chunkSize=Math.max(3,Math.min(9,Math.round(base+(wps<2?1:0)-(wps>3.7?1:0))));
  const maxLines=input.maxLines??(input.preset==='viral'?2:3);
  const warnings:string[]=[];
  if(wps>4.2) warnings.push('Narration quá nhanh cho subtitle dễ đọc; nên rút gọn copy hoặc tăng duration.');
  if(wps<1.15 && list.length>4) warnings.push('Subtitle pacing khá chậm; có thể giữ câu lâu hơn hoặc giảm số chunk.');
  if(list.length>36 && duration<8) warnings.push('Text density cao cho một scene ngắn.');
  return {wordsPerSecond:Number(wps.toFixed(2)),chunkSize,chunks:chunksOf(list,chunkSize),maxLines,emphasisBudget:input.preset==='viral'?2:1,warnings};
};
