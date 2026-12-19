export type TimelineTransition = 'cut' | 'fade' | 'slide' | 'wipe' | 'zoom' | 'blur';

export interface TimelineClip {
  id: string;
  sceneIndex: number;
  durationFrames: number;
  trimStartFrames: number;
  trimEndFrames: number;
  transitionOut: TimelineTransition;
  muted: boolean;
  solo: boolean;
}

export interface TimelineState { fps: number; clips: TimelineClip[]; }

const normalizeClip = (clip: TimelineClip): TimelineClip => {
  const durationFrames = Math.max(1, Math.round(clip.durationFrames));
  const trimStartFrames = Math.min(durationFrames - 1, Math.max(0, Math.round(clip.trimStartFrames)));
  const trimEndFrames = Math.min(durationFrames - trimStartFrames - 1, Math.max(0, Math.round(clip.trimEndFrames)));
  return {...clip,durationFrames,trimStartFrames,trimEndFrames};
};

export const effectiveClipFrames = (clip: TimelineClip) => Math.max(1, clip.durationFrames - clip.trimStartFrames - clip.trimEndFrames);

export const createTimelineState = (sceneDurations: Array<{sceneIndex:number;durationFrames:number}>, fps=30): TimelineState => ({
  fps: Math.max(1,Math.round(fps)),
  clips: sceneDurations.map((scene)=>normalizeClip({id:`scene-${scene.sceneIndex}`,sceneIndex:scene.sceneIndex,durationFrames:scene.durationFrames,trimStartFrames:0,trimEndFrames:0,transitionOut:'cut',muted:false,solo:false})),
});

export const reorderTimelineClip = (state: TimelineState, from: number, to: number): TimelineState => {
  const clips=[...state.clips];
  if(from<0||from>=clips.length||to<0||to>=clips.length||from===to) return state;
  const [clip]=clips.splice(from,1); clips.splice(to,0,clip); return {...state,clips};
};

export const updateTimelineClip = (state: TimelineState, id: string, patch: Partial<Omit<TimelineClip,'id'|'sceneIndex'>>): TimelineState => ({
  ...state,clips:state.clips.map((clip)=>clip.id===id?normalizeClip({...clip,...patch}):clip),
});

export const timelineDurationFrames = (state: TimelineState) => state.clips.reduce((sum,clip)=>sum+effectiveClipFrames(clip),0);

export const resolveTimelineFrame = (state: TimelineState, frame: number) => {
  const total=timelineDurationFrames(state); const safe=Math.min(Math.max(0,Math.floor(frame)),Math.max(0,total-1));
  let cursor=0;
  for(const clip of state.clips){const len=effectiveClipFrames(clip); if(safe<cursor+len)return {clip,localFrame:safe-cursor+clip.trimStartFrames,timelineLocalFrame:safe-cursor,startFrame:cursor}; cursor+=len;}
  const clip=state.clips[state.clips.length-1]; return clip?{clip,localFrame:clip.durationFrames-1,timelineLocalFrame:effectiveClipFrames(clip)-1,startFrame:Math.max(0,total-effectiveClipFrames(clip))}:null;
};

export const audibleClipIds = (state: TimelineState) => {
  const solo=state.clips.filter((clip)=>clip.solo);
  return (solo.length?solo:state.clips.filter((clip)=>!clip.muted)).map((clip)=>clip.id);
};
