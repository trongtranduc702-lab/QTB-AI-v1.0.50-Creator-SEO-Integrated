import type {AiVideoProductionPlan} from './production-plan';
import {effectiveClipFrames, timelineDurationFrames, type TimelineState} from './timeline-editor';
import {buildPreviewPlayerModel} from './preview-player';
import {getCreatorExportPreset, safeContentRect, type ExportPresetId} from './export-presets';
import {planSmartRerender, type SceneRenderFingerprint} from './smart-rerender';

export type RenderValidationSeverity = 'error' | 'warning' | 'info';
export type RenderValidationArea = 'timing' | 'preview' | 'subtitle' | 'transition' | 'media' | 'cache' | 'export';

export interface RenderValidationFinding {
  id: string;
  severity: RenderValidationSeverity;
  area: RenderValidationArea;
  message: string;
  sceneIndex?: number;
  suggestion?: string;
}

export interface RenderMetadataContract {
  width: number;
  height: number;
  sourceFps: number;
  targetFps: number;
  sourceFrames: number;
  targetFrames: number;
  durationSec: number;
}

export interface RenderValidationInput {
  plan: AiVideoProductionPlan;
  timeline: TimelineState;
  exportPreset: ExportPresetId;
  previousFingerprints?: readonly SceneRenderFingerprint[];
  subtitleBottomPx?: number;
  subtitleTopPx?: number;
}

export interface RenderValidationReport {
  passed: boolean;
  score: number;
  metadata: RenderMetadataContract;
  findings: RenderValidationFinding[];
  renderSceneIndexes: number[];
  reuseSceneIndexes: number[];
}

const penalty = (severity:RenderValidationSeverity) => severity === 'error' ? 25 : severity === 'warning' ? 7 : 1;
const unique = <T,>(items:T[]) => [...new Set(items)];

export const buildRenderMetadataContract = (
  timeline: TimelineState,
  exportPreset: ExportPresetId,
):RenderMetadataContract => {
  const preset = getCreatorExportPreset(exportPreset);
  const sourceFrames = timelineDurationFrames(timeline);
  const sourceFps = Math.max(1,timeline.fps);
  const durationSec = sourceFrames/sourceFps;
  const targetFps = preset.fps;
  return {
    width:preset.width,
    height:preset.height,
    sourceFps,
    targetFps,
    sourceFrames,
    targetFrames:Math.max(1,Math.round(durationSec*targetFps)),
    durationSec,
  };
};

const validateTiming = (input:RenderValidationInput, findings:RenderValidationFinding[]) => {
  const preview = buildPreviewPlayerModel(input.timeline.clips.map((clip)=>({index:clip.sceneIndex,durationFrames:effectiveClipFrames(clip)})),input.timeline.fps);
  const frames = timelineDurationFrames(input.timeline);
  if (preview.totalFrames !== frames) findings.push({id:'preview-render-frame-drift',severity:'error',area:'preview',message:`Preview ${preview.totalFrames}f lệch render timeline ${frames}f.`,suggestion:'Dùng effectiveClipFrames làm nguồn thời lượng duy nhất cho preview và render.'});
  if (input.timeline.clips.some((clip)=>effectiveClipFrames(clip)<6)) findings.push({id:'render-micro-clip',severity:'warning',area:'timing',message:'Có clip dưới 6 frame sau trim; transition/subtitle có thể nháy.',suggestion:'Clamp trim hoặc gộp scene quá ngắn.'});
  const ids=input.timeline.clips.map((clip)=>clip.id);
  if(unique(ids).length!==ids.length) findings.push({id:'duplicate-render-clip-id',severity:'error',area:'timing',message:'Timeline có clip id trùng; cache và scene selection có thể map sai.'});
};

const validateTransitions = (input:RenderValidationInput, findings:RenderValidationFinding[]) => {
  input.timeline.clips.forEach((clip,index)=>{
    if(index===input.timeline.clips.length-1 && clip.transitionOut!=='cut') findings.push({id:'last-scene-transition',severity:'info',area:'transition',sceneIndex:clip.sceneIndex,message:'Scene cuối có transitionOut nhưng không có scene kế tiếp; render nên bỏ qua transition này.'});
    if(clip.transitionOut!=='cut' && effectiveClipFrames(clip)<12) findings.push({id:`short-transition-${clip.id}`,severity:'warning',area:'transition',sceneIndex:clip.sceneIndex,message:'Scene quá ngắn so với transition, dễ tạo flash/overlap khó đọc.',suggestion:'Dùng cut/fade ngắn hoặc tăng thời lượng scene.'});
  });
};

const validateSubtitleSafeZone = (input:RenderValidationInput, findings:RenderValidationFinding[]) => {
  const preset=getCreatorExportPreset(input.exportPreset);
  const safe=safeContentRect(preset);
  const top=input.subtitleTopPx ?? Math.round(safe.y + safe.height*.66);
  const bottom=input.subtitleBottomPx ?? Math.round(safe.y + safe.height*.90);
  if(top < safe.y || bottom > safe.y+safe.height) findings.push({id:'subtitle-safe-zone-overflow',severity:'error',area:'subtitle',message:'Vùng subtitle giả định nằm ngoài safe zone của preset export.',suggestion:'Clamp subtitle container vào safeContentRect trước Final render.'});
  if(bottom-top > safe.height*.34) findings.push({id:'subtitle-block-too-tall',severity:'warning',area:'subtitle',message:'Subtitle block chiếm quá nhiều chiều cao safe zone.',suggestion:'Giảm words/chunk, font scale hoặc số dòng hiển thị.'});
};

const validateMedia = (input:RenderValidationInput, findings:RenderValidationFinding[]) => {
  const selectionByScene=new Map(input.plan.media.map((item)=>[item.sceneIndex,item]));
  for(const scene of input.plan.scenes){
    const selection=selectionByScene.get(scene.index);
    const external=['image','video','browser','phone'].includes(scene.quality.media.kind);
    if(external && scene.quality.media.role!=='none' && !selection?.candidate){
      findings.push({id:`render-media-missing-${scene.index}`,severity:'warning',area:'media',sceneIndex:scene.index,message:'Scene cần external media nhưng chưa có candidate; Final render sẽ phải dùng fallback graphic.',suggestion:'Thêm source/B-roll phù hợp hoặc xác nhận fallback trước export.'});
    }
  }
};

const validateExportContract = (input:RenderValidationInput, metadata:RenderMetadataContract, findings:RenderValidationFinding[]) => {
  if(metadata.targetFps!==metadata.sourceFps){
    findings.push({id:'fps-retime-required',severity:'warning',area:'export',message:`Timeline ${metadata.sourceFps}fps nhưng preset ${metadata.targetFps}fps. Final render phải dùng ${metadata.targetFrames} frame để giữ nguyên ${metadata.durationSec.toFixed(2)}s.`,suggestion:'Không chỉ đổi --fps; phải cập nhật durationInFrames theo target FPS.'});
  }
  if(metadata.width<=0||metadata.height<=0||metadata.targetFrames<=0) findings.push({id:'invalid-render-metadata',severity:'error',area:'export',message:'Render metadata không hợp lệ.'});
};

export const validateCreatorRender = (input:RenderValidationInput):RenderValidationReport => {
  const findings:RenderValidationFinding[]=[];
  const metadata=buildRenderMetadataContract(input.timeline,input.exportPreset);
  validateTiming(input,findings);
  validateTransitions(input,findings);
  validateSubtitleSafeZone(input,findings);
  validateMedia(input,findings);
  validateExportContract(input,metadata,findings);

  const rerender=input.previousFingerprints
    ? planSmartRerender(input.previousFingerprints,input.plan.fingerprints,{transitionOverlap:true})
    : {renderSceneIndexes:input.plan.scenes.map((scene)=>scene.index),reuseSceneIndexes:[],invalidateFromSceneIndex:input.plan.scenes[0]?.index ?? null,reasonByScene:{}};
  if(input.previousFingerprints && rerender.renderSceneIndexes.length===0) findings.push({id:'cache-full-reuse',severity:'info',area:'cache',message:'Không có scene thay đổi; có thể reuse toàn bộ cache render.'});
  const score=Math.max(0,100-findings.reduce((sum,item)=>sum+penalty(item.severity),0));
  return {passed:!findings.some((item)=>item.severity==='error'),score,metadata,findings,renderSceneIndexes:rerender.renderSceneIndexes,reuseSceneIndexes:rerender.reuseSceneIndexes};
};
