import type {AiVideoStyleTokens, SceneArchetype} from './types';

export type PreviewQuality = 'draft' | 'balanced' | 'final';
export type MediaRole = 'primary' | 'support' | 'none';
export type MediaKind = 'image' | 'video' | 'browser' | 'phone' | 'generated' | 'none';
export type TransitionKind = 'fade' | 'slide-left' | 'slide-right' | 'wipe-left' | 'wipe-right' | 'flip-left' | 'flip-right';

export interface AiVideoPacingPlan {
  density: 'sparse' | 'normal' | 'dense';
  suggestedSeconds: number;
  maxCaptionWords: number;
  cutCadence: 'slow' | 'medium' | 'fast';
}

export interface AiVideoMediaPlan {
  role: MediaRole;
  kind: MediaKind;
  reason: string;
  cropIntent: 'subject-center' | 'top-safe' | 'screen-readable' | 'full-context' | 'free';
  preferMotion: boolean;
}

export interface AiVideoTransitionPlan {
  kind: TransitionKind;
  durationInFrames: number;
  reason: string;
}

export interface AiVideoQualityPlan {
  archetype: SceneArchetype;
  pacing: AiVideoPacingPlan;
  media: AiVideoMediaPlan;
  transitionOut: AiVideoTransitionPlan;
  emphasisWords: string[];
}

const numberLike = /(?:\d+[.,]?\d*%?|\d+[.,]?\d*\s?(?:k|m|triệu|tỷ|nghìn))/giu;

export const extractEmphasisWords = (narration: string, limit = 4): string[] => {
  const clean = narration.replace(/[“”"'()[\]{}]/g, ' ');
  const numeric = clean.match(numberLike) ?? [];
  const tokens = clean
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}%]+|[^\p{L}\p{N}%]+$/gu, ''))
    .filter(Boolean)
    .filter((word) => word.length >= 6 || /\d/.test(word));
  const unique = [...numeric, ...tokens].filter((word, index, all) =>
    all.findIndex((candidate) => candidate.toLocaleLowerCase('vi') === word.toLocaleLowerCase('vi')) === index,
  );
  return unique.slice(0, limit);
};

export const planPacing = (
  narration: string,
  archetype: SceneArchetype,
  preset: AiVideoStyleTokens,
): AiVideoPacingPlan => {
  const words = narration.trim().split(/\s+/).filter(Boolean).length;
  const baseSeconds = Math.max(1.6, Math.min(8, words / 3.1));
  const archetypeFactor = archetype === 'hook' ? 0.72 : archetype === 'emotional-hold' ? 1.28 : archetype === 'data' ? 1.14 : 1;
  const styleFactor = preset.id === 'viral' ? 0.88 : preset.id === 'cinematic' ? 1.08 : 1;
  const suggestedSeconds = Math.round(baseSeconds * archetypeFactor * styleFactor * 10) / 10;
  const density = words > 24 ? 'dense' : words < 10 ? 'sparse' : 'normal';
  const cutCadence = preset.id === 'viral' || archetype === 'hook' || archetype === 'montage'
    ? 'fast'
    : archetype === 'emotional-hold' || archetype === 'data'
      ? 'slow'
      : 'medium';
  return {
    density,
    suggestedSeconds,
    maxCaptionWords: preset.id === 'viral' ? 5 : density === 'dense' ? 6 : 7,
    cutCadence,
  };
};

export const planMedia = (narration: string, archetype: SceneArchetype): AiVideoMediaPlan => {
  const text = narration.toLocaleLowerCase('vi');
  if (archetype === 'device-demo') {
    return {role: 'primary', kind: /điện thoại|phone/.test(text) ? 'phone' : 'browser', reason: 'Product/UI narration is strongest when the interface becomes the dominant visual.', cropIntent: 'screen-readable', preferMotion: true};
  }
  if (archetype === 'source-media') {
    const kind: MediaKind = /video|clip|b-roll/.test(text) ? 'video' : 'image';
    return {role: 'primary', kind, reason: 'The narration explicitly references source media, so evidence should lead instead of decorative graphics.', cropIntent: 'full-context', preferMotion: true};
  }
  if (archetype === 'data' || archetype === 'diagram' || archetype === 'process' || archetype === 'timeline' || archetype === 'comparison') {
    return {role: 'support', kind: 'generated', reason: 'A generated explanatory visual is more useful than generic stock media for structured information.', cropIntent: 'free', preferMotion: false};
  }
  if (archetype === 'hook' || archetype === 'montage') {
    return {role: 'primary', kind: 'generated', reason: 'A strong dominant visual helps the opening/montage land faster than a text-only card.', cropIntent: 'subject-center', preferMotion: true};
  }
  return {role: 'none', kind: 'none', reason: 'This beat can remain typography/graphic-led without forcing irrelevant B-roll.', cropIntent: 'free', preferMotion: false};
};

export const planTransition = (
  current: SceneArchetype,
  next: SceneArchetype | undefined,
  preset: AiVideoStyleTokens,
  sceneIndex: number,
): AiVideoTransitionPlan => {
  if (!next) return {kind: 'fade', durationInFrames: 12, reason: 'Final scene exits cleanly without adding a new directional cue.'};
  if (current === 'comparison' || next === 'comparison') {
    return {kind: sceneIndex % 2 ? 'wipe-right' : 'wipe-left', durationInFrames: 16, reason: 'A directional wipe reinforces the visual split/comparison.'};
  }
  if (current === 'timeline' || next === 'timeline' || current === 'process' || next === 'process') {
    return {kind: 'slide-right', durationInFrames: 17, reason: 'Directional progression visually matches sequence and forward movement.'};
  }
  if (preset.transitionBias === 'technical' && (current === 'device-demo' || next === 'device-demo' || current === 'diagram' || next === 'diagram')) {
    return {kind: sceneIndex % 2 ? 'flip-left' : 'flip-right', durationInFrames: 18, reason: 'Technical flip is reserved for interface/system beats rather than used randomly.'};
  }
  if (preset.transitionBias === 'energetic') {
    return {kind: sceneIndex % 2 ? 'slide-left' : 'slide-right', durationInFrames: 15, reason: 'Short-form pacing benefits from a concise directional cut while preserving semantic continuity.'};
  }
  return {kind: 'fade', durationInFrames: preset.transitionBias === 'soft' ? 18 : 15, reason: 'A soft transition avoids competing with the scene content.'};
};
