import {describe, expect, it} from 'vitest';
import {buildAiVideoProductionPlan} from './production-plan';
import {buildProductionAnalytics} from './production-analytics';
import {createReviewState, setProjectReviewStatus} from './collaboration-review';
import {createTimelineState, reorderTimelineClip, updateTimelineClip} from './timeline-editor';
import {createCreatorWorkflowState, markWorkflowMutation, selectWorkflowScene, syncWorkflowContext} from './creator-workflow';

const plan = buildAiVideoProductionPlan([
  'Hook thật mạnh trong ba giây đầu.',
  'Giải thích dữ liệu và con số quan trọng 42 phần trăm.',
  'Kết thúc bằng lời kêu gọi hành động rõ ràng.',
]);
const timeline = createTimelineState(plan.scenes.map((scene) => ({sceneIndex: scene.index, durationFrames: 90})), 30);
const analytics = buildProductionAnalytics({storyboard: plan.storyboardQa});

const context = (nextTimeline = timeline) => ({
  plan,
  timeline: nextTimeline,
  review: setProjectReviewStatus(createReviewState(), 'approved' as const),
  analytics: {...analytics, readyForFinal: true},
  exportPreset: 'tiktok' as const,
});

describe('creator workflow v2.69', () => {
  it('keeps preview selection in sync with scene selection', () => {
    const state = createCreatorWorkflowState(context());
    const selected = selectWorkflowScene(state, timeline, 2);
    expect(selected.selectedScene).toBe(2);
    expect(selected.previewFrame).toBe(180);
  });

  it('preserves selection after reorder and clamps preview to that scene', () => {
    const state = selectWorkflowScene(createCreatorWorkflowState(context()), timeline, 1);
    const reordered = reorderTimelineClip(timeline, 1, 0);
    const synced = syncWorkflowContext(state, context(reordered));
    expect(synced.selectedScene).toBe(1);
    expect(synced.previewFrame).toBeLessThan(90);
  });

  it('tracks dirty scenes without duplicates', () => {
    let state = createCreatorWorkflowState(context());
    state = markWorkflowMutation(state, 'scene-edit', [1, 1]);
    expect(state.dirtySceneIds).toEqual(['scene-1']);
  });

  it('recomputes export gate when timeline duration changes', () => {
    let long = timeline;
    for (const clip of long.clips) long = updateTimelineClip(long, clip.id, {durationFrames: 200000});
    const state = createCreatorWorkflowState({...context(long), exportPreset: 'reels'});
    expect(state.exportBlockedReasons.some((reason) => reason.includes('vượt giới hạn'))).toBe(true);
  });
});

describe('creator workflow v2.70 polish',()=>{
  it('uses zero-based scene ids consistently with timeline ids',()=>{
    expect(timeline.clips.map((clip)=>clip.id)).toEqual(['scene-0','scene-1','scene-2']);
  });
});
