import {planAiVideoAudio, type SceneAudioDirection} from './audio-director';
import {planMediaSequence, type AiMediaCandidate, type AiMediaSelection} from './media-intelligence';
import {composeAiVideoScenes, type AiComposedScene} from './scene-composer';
import {auditStoryboard, type StoryboardQaReport} from './storyboard-qa';
import {fingerprintAiVideoScenes, type SceneRenderFingerprint} from './smart-rerender';
import {createStudioConfig, type AiVideoTemplateStudioConfig} from './studio';
import {planVisualConsistency, type SceneConsistencyDirection} from './visual-consistency';

export interface AiVideoProductionPlan {
  studio: AiVideoTemplateStudioConfig;
  scenes: AiComposedScene[];
  media: AiMediaSelection[];
  storyboardQa: StoryboardQaReport;
  audio: SceneAudioDirection[];
  consistency: SceneConsistencyDirection[];
  fingerprints: SceneRenderFingerprint[];
  readyForFinalRender: boolean;
}

export interface BuildAiVideoProductionPlanOptions {
  studio?: AiVideoTemplateStudioConfig;
  mediaCandidates?: readonly AiMediaCandidate[];
  sourceMediaByScene?: readonly boolean[];
}

export const buildAiVideoProductionPlan = (
  narrations: readonly string[],
  options: BuildAiVideoProductionPlanOptions = {},
): AiVideoProductionPlan => {
  const studio = options.studio ?? createStudioConfig('cinematic');
  const scenes = composeAiVideoScenes(narrations, {studio, sourceMediaByScene: options.sourceMediaByScene});
  const media = planMediaSequence(scenes, options.mediaCandidates ?? []);
  const storyboardQa = auditStoryboard(scenes, media);
  const audio = planAiVideoAudio(scenes, studio.basePreset);
  const consistency = planVisualConsistency(scenes, studio);
  const extraFingerprintByScene = new Map<number, string>();
  audio.forEach((item) => extraFingerprintByScene.set(item.sceneIndex, JSON.stringify(item)));
  consistency.forEach((item) => extraFingerprintByScene.set(item.sceneIndex, `${extraFingerprintByScene.get(item.sceneIndex) ?? ''}|${JSON.stringify(item)}`));
  const fingerprints = fingerprintAiVideoScenes(scenes, media, {extraFingerprintByScene});
  return {
    studio,
    scenes,
    media,
    storyboardQa,
    audio,
    consistency,
    fingerprints,
    readyForFinalRender: storyboardQa.passed && scenes.length > 0,
  };
};
