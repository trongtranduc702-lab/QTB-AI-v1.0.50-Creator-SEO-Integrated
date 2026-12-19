import {directAiVideoScene} from './director';
import {planAiVideoQuality} from './quality-planner';
import type {AiVideoQualityPlan} from './quality';
import type {AiVideoTemplateStudioConfig} from './studio';
import {createStudioConfig} from './studio';
import type {CameraMove, SceneArchetype} from './types';

export type SceneComposition =
  | 'hero-typography'
  | 'media-fullbleed'
  | 'media-split'
  | 'stat-focus'
  | 'chart-stage'
  | 'compare-split'
  | 'steps-stack'
  | 'timeline-track'
  | 'device-frame'
  | 'node-diagram'
  | 'montage-grid'
  | 'quiet-focus';

export interface AiComposedScene {
  index: number;
  narration: string;
  archetype: SceneArchetype;
  composition: SceneComposition;
  dominantElement: 'headline' | 'media' | 'data' | 'device' | 'diagram';
  camera: CameraMove;
  cameraIntensity: number;
  quality: AiVideoQualityPlan;
  headlineMaxWords: number;
  visualInstruction: string;
  motionInstruction: string;
}

const compositionFor = (archetype: SceneArchetype, hasSourceMedia: boolean): SceneComposition => {
  switch (archetype) {
    case 'hook': return hasSourceMedia ? 'media-fullbleed' : 'hero-typography';
    case 'kinetic-text': return 'hero-typography';
    case 'data': return 'stat-focus';
    case 'comparison': return 'compare-split';
    case 'process': return 'steps-stack';
    case 'timeline': return 'timeline-track';
    case 'device-demo': return 'device-frame';
    case 'source-media': return 'media-fullbleed';
    case 'diagram': return 'node-diagram';
    case 'montage': return hasSourceMedia ? 'montage-grid' : 'media-split';
    case 'emotional-hold': return hasSourceMedia ? 'media-fullbleed' : 'quiet-focus';
  }
};

const dominantFor = (composition: SceneComposition): AiComposedScene['dominantElement'] => {
  if (['media-fullbleed', 'media-split', 'montage-grid'].includes(composition)) return 'media';
  if (['stat-focus', 'chart-stage'].includes(composition)) return 'data';
  if (composition === 'device-frame') return 'device';
  if (composition === 'node-diagram') return 'diagram';
  return 'headline';
};

const visualInstructionFor = (composition: SceneComposition): string => {
  const map: Record<SceneComposition, string> = {
    'hero-typography': 'Use one dominant phrase with strong hierarchy; avoid surrounding it with multiple cards.',
    'media-fullbleed': 'Let relevant source media dominate the frame; preserve subject/evidence and layer only essential copy.',
    'media-split': 'Balance one media region with one concise explanatory region; keep the split visually asymmetric.',
    'stat-focus': 'Make the key number/result dominant, with one supporting visual cue or compact chart.',
    'chart-stage': 'Use a readable data visualization with labels inside the mobile safe area.',
    'compare-split': 'Give both sides clear visual separation and opposing hierarchy/motion.',
    'steps-stack': 'Reveal a small number of steps progressively instead of presenting a dense checklist at once.',
    'timeline-track': 'Use directional progression with visible milestones and one active point at a time.',
    'device-frame': 'Make the browser/phone UI readable and dominant; do not crop interface evidence.',
    'node-diagram': 'Explain relationships spatially with a small graph/flow, progressive highlights, and minimal labels.',
    'montage-grid': 'Use 2–4 distinct shots with staggered timing; avoid equal-weight tiled cards.',
    'quiet-focus': 'Reduce visual density, hold a single subject/idea, and give narration room to breathe.',
  };
  return map[composition];
};

export interface ComposeAiVideoOptions {
  studio?: AiVideoTemplateStudioConfig;
  sourceMediaByScene?: readonly boolean[];
}

export const composeAiVideoScenes = (
  narrations: readonly string[],
  options: ComposeAiVideoOptions = {},
): AiComposedScene[] => {
  const studio = options.studio ?? createStudioConfig('cinematic');
  const qualities = planAiVideoQuality(narrations.map((narration) => ({narration})), studio.basePreset);
  const enabled = new Set(studio.scenes.enabled);
  let prior: SceneArchetype | undefined;
  let priorComposition: SceneComposition | undefined;
  let priorDominant: AiComposedScene['dominantElement'] | undefined;
  let sameRun = 0;

  const varyRepeatedComposition = (composition: SceneComposition, archetype: SceneArchetype, hasSourceMedia: boolean): SceneComposition => {
    if (composition !== priorComposition) return composition;
    if (archetype === 'data') return composition === 'stat-focus' ? 'chart-stage' : 'stat-focus';
    if (archetype === 'kinetic-text') return hasSourceMedia ? 'media-split' : 'quiet-focus';
    if (archetype === 'montage') return hasSourceMedia ? 'montage-grid' : 'hero-typography';
    if (archetype === 'process') return 'timeline-track';
    if (archetype === 'timeline') return 'steps-stack';
    if (archetype === 'comparison') return 'media-split';
    return composition;
  };

  return narrations.map((narration, index) => {
    let direction = directAiVideoScene(narration, index);
    if (!enabled.has(direction.archetype)) {
      const preferred = studio.scenes.preferred.find((candidate) => enabled.has(candidate));
      direction = {...direction, archetype: preferred ?? 'kinetic-text'};
    }
    sameRun = prior === direction.archetype ? sameRun + 1 : 1;
    if (sameRun > studio.scenes.maxSameArchetypeInRow) {
      const replacement = studio.scenes.preferred.find((candidate) => enabled.has(candidate) && candidate !== direction.archetype);
      if (replacement) {
        direction = directAiVideoScene(narration, index);
        direction = {...direction, archetype: replacement};
        sameRun = 1;
      }
    }
    prior = direction.archetype;

    const hasSourceMedia = Boolean(options.sourceMediaByScene?.[index]);
    const baseComposition = compositionFor(direction.archetype, hasSourceMedia);
    let composition = varyRepeatedComposition(baseComposition, direction.archetype, hasSourceMedia);
    let dominant = dominantFor(composition);
    if (composition === priorComposition && dominant === priorDominant && direction.archetype !== 'hook') {
      composition = dominant === 'media' ? 'hero-typography' : 'media-split';
      dominant = dominantFor(composition);
    }
    const camera = studio.motion.defaultCamera === 'auto' ? direction.camera : studio.motion.defaultCamera;
    const quality = {...qualities[index], archetype: direction.archetype};
    priorComposition = composition;
    priorDominant = dominant;
    return {
      index,
      narration,
      archetype: direction.archetype,
      composition,
      dominantElement: dominant,
      camera,
      cameraIntensity: studio.motion.cameraIntensity * studio.motion.motionScale,
      quality,
      headlineMaxWords: direction.archetype === 'hook' ? 7 : studio.basePreset === 'viral' ? 8 : 10,
      visualInstruction: visualInstructionFor(composition),
      motionInstruction: `${camera === 'none' ? 'Keep camera locked' : `Use ${camera}`} at ${Math.round(studio.motion.cameraIntensity * studio.motion.motionScale * 100)}% intensity; movement must support ${direction.archetype} meaning rather than decorate the scene.`,
    };
  });
};
