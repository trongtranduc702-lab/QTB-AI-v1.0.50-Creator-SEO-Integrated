import type {AiVideoProductionPlan} from './production-plan';
import type {ReviewState} from './collaboration-review';
import {buildReviewSummary} from './collaboration-review';
import type {ExportPresetId} from './export-presets';
import {getCreatorExportPreset, validateExportDuration} from './export-presets';
import type {ProductionAnalyticsReport} from './production-analytics';
import type {CreatorPreviewMode} from './production-control';
import type {TimelineState} from './timeline-editor';
import {effectiveClipFrames, timelineDurationFrames} from './timeline-editor';
import {buildPreviewPlayerModel, seekFrameForScene} from './preview-player';

export type CreatorWorkspaceSurface = 'preview' | 'timeline' | 'scene' | 'assets' | 'review' | 'export' | 'history' | 'analytics' | 'batch' | 'quality' | 'readiness' | 'runtime';
export type CreatorMutationReason = 'scene-edit' | 'timeline-edit' | 'ai-fix' | 'template-change' | 'asset-change' | 'review-change' | 'export-change' | 'none';

export interface CreatorWorkflowState {
  selectedScene: number;
  previewFrame: number;
  previewMode: CreatorPreviewMode;
  activeSurface: CreatorWorkspaceSurface;
  mobilePanelOpen: boolean;
  dirtySceneIds: string[];
  lastMutation: CreatorMutationReason;
  exportBlockedReasons: string[];
}

export interface CreatorWorkflowContext {
  plan: AiVideoProductionPlan;
  timeline: TimelineState;
  review: ReviewState;
  analytics: ProductionAnalyticsReport;
  exportPreset: ExportPresetId;
}

const unique = (items: string[]) => [...new Set(items)];
const sceneId = (sceneIndex: number) => `scene-${sceneIndex}`;

export const timelinePreviewScenes = (timeline: TimelineState) => timeline.clips.map((clip) => ({
  index: clip.sceneIndex,
  durationFrames: effectiveClipFrames(clip),
}));

export const workflowDurationSec = (timeline: TimelineState) => timelineDurationFrames(timeline) / Math.max(1, timeline.fps);

export const buildExportGate = (context: CreatorWorkflowContext): string[] => {
  const reasons: string[] = [];
  const review = buildReviewSummary(context.review);
  if (!context.analytics.readyForFinal) reasons.push('Quality/QA chưa đạt mức Final.');
  if (!context.plan.readyForFinalRender) reasons.push('Production plan còn lỗi QA bắt buộc.');
  if (context.review.comments.length > 0 && !review.canPublish) reasons.push('Review chưa được Approved hoặc còn yêu cầu chỉnh sửa.');
  const duration = validateExportDuration(getCreatorExportPreset(context.exportPreset), workflowDurationSec(context.timeline));
  if (!duration.ok && duration.warning) reasons.push(duration.warning);
  return unique(reasons);
};

export const createCreatorWorkflowState = (
  context: CreatorWorkflowContext,
  initial?: Partial<CreatorWorkflowState>,
): CreatorWorkflowState => {
  const firstScene = context.timeline.clips[0]?.sceneIndex ?? context.plan.scenes[0]?.index ?? 0;
  const requestedScene = initial?.selectedScene ?? firstScene;
  const available = new Set(context.timeline.clips.map((clip) => clip.sceneIndex));
  const selectedScene = available.has(requestedScene) ? requestedScene : firstScene;
  const previewModel = buildPreviewPlayerModel(timelinePreviewScenes(context.timeline), context.timeline.fps);
  return {
    selectedScene,
    previewFrame: seekFrameForScene(previewModel, selectedScene),
    previewMode: initial?.previewMode ?? 'balanced',
    activeSurface: initial?.activeSurface ?? 'preview',
    mobilePanelOpen: initial?.mobilePanelOpen ?? false,
    dirtySceneIds: unique(initial?.dirtySceneIds ?? []),
    lastMutation: initial?.lastMutation ?? 'none',
    exportBlockedReasons: buildExportGate(context),
  };
};

export const selectWorkflowScene = (state: CreatorWorkflowState, timeline: TimelineState, selectedScene: number): CreatorWorkflowState => {
  const available = timeline.clips.some((clip) => clip.sceneIndex === selectedScene);
  if (!available) return state;
  const model = buildPreviewPlayerModel(timelinePreviewScenes(timeline), timeline.fps);
  return {...state, selectedScene, previewFrame: seekFrameForScene(model, selectedScene)};
};

export const markWorkflowMutation = (
  state: CreatorWorkflowState,
  reason: CreatorMutationReason,
  sceneIndexes: number[] = [],
): CreatorWorkflowState => ({
  ...state,
  dirtySceneIds: unique([...state.dirtySceneIds, ...sceneIndexes.map(sceneId)]),
  lastMutation: reason,
});

export const clearWorkflowDirtyScenes = (state: CreatorWorkflowState, sceneIndexes?: number[]): CreatorWorkflowState => {
  if (!sceneIndexes?.length) return {...state, dirtySceneIds: [], lastMutation: 'none'};
  const removing = new Set(sceneIndexes.map(sceneId));
  return {...state, dirtySceneIds: state.dirtySceneIds.filter((id) => !removing.has(id))};
};

export const syncWorkflowContext = (state: CreatorWorkflowState, context: CreatorWorkflowContext): CreatorWorkflowState => {
  const clips = context.timeline.clips;
  const selectedScene = clips.some((clip) => clip.sceneIndex === state.selectedScene)
    ? state.selectedScene
    : (clips[0]?.sceneIndex ?? context.plan.scenes[0]?.index ?? 0);
  const model = buildPreviewPlayerModel(timelinePreviewScenes(context.timeline), context.timeline.fps);
  const maxFrame = Math.max(0, model.totalFrames - 1);
  const frameStillMatchesSelected = model.ranges.some((range) => range.sceneIndex === selectedScene && state.previewFrame >= range.startFrame && state.previewFrame <= range.endFrame);
  return {
    ...state,
    selectedScene,
    previewFrame: frameStillMatchesSelected ? Math.min(state.previewFrame, maxFrame) : seekFrameForScene(model, selectedScene),
    exportBlockedReasons: buildExportGate(context),
  };
};

export const canFinalExport = (state: CreatorWorkflowState) => state.exportBlockedReasons.length === 0;
