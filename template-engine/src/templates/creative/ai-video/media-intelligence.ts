import type {AiComposedScene} from './scene-composer';
import {assessMediaQuality} from './media-quality';

export type AssetKind = 'image' | 'video' | 'browser' | 'phone' | 'chart' | 'diagram';

export interface AiMediaCandidate {
  id: string;
  kind: AssetKind;
  path: string;
  tags?: string[];
  width?: number;
  height?: number;
  durationSeconds?: number;
  hasText?: boolean;
  sourceLabel?: string;
  subjectPosition?: 'left' | 'center' | 'right' | 'unknown';
}

export interface AiMediaSelection {
  sceneIndex: number;
  candidate: AiMediaCandidate | null;
  score: number;
  reason: string;
  objectFit: 'cover' | 'contain';
  objectPosition: string;
  reusePenalty: number;
  shot: 'locked' | 'push-in' | 'drift' | 'pan-left' | 'pan-right';
}

const terms = (value: string) => new Set(value.toLocaleLowerCase('vi').split(/[^\p{L}\p{N}%]+/u).filter((token) => token.length > 2));

const semanticScore = (narration: string, candidate: AiMediaCandidate): number => {
  const a = terms(narration);
  const b = terms((candidate.tags ?? []).join(' '));
  let matches = 0;
  for (const token of a) if (b.has(token)) matches += 1;
  return Math.min(5, matches) * 8;
};

const kindScore = (scene: AiComposedScene, candidate: AiMediaCandidate): number => {
  const expected = scene.quality.media.kind;
  if (expected === 'none') return -8;
  if (expected === candidate.kind) return 25;
  if (expected === 'generated' && (candidate.kind === 'chart' || candidate.kind === 'diagram')) {
    const structured = ['data', 'diagram', 'process', 'timeline', 'comparison'].includes(scene.archetype);
    return structured ? 18 : -10;
  }
  if (expected === 'browser' && candidate.kind === 'phone') return 8;
  if (expected === 'phone' && candidate.kind === 'browser') return 8;
  if (expected === 'image' && candidate.kind === 'video') return 6;
  if (expected === 'video' && candidate.kind === 'image') return 4;
  return 0;
};

const readabilityScore = (scene: AiComposedScene, candidate: AiMediaCandidate): number => {
  if (scene.archetype === 'device-demo' && candidate.hasText) return 8;
  if ((candidate.kind === 'browser' || candidate.kind === 'phone') && !candidate.hasText) return -4;
  return 0;
};

const cropFor = (candidate: AiMediaCandidate, scene: AiComposedScene): Pick<AiMediaSelection, 'objectFit' | 'objectPosition'> => {
  const preserve = candidate.kind === 'browser' || candidate.kind === 'phone' || candidate.kind === 'chart' || candidate.kind === 'diagram' || scene.quality.media.cropIntent === 'full-context';
  const objectFit = preserve ? 'contain' : 'cover';
  const objectPosition = candidate.subjectPosition === 'left' ? '38% 50%'
    : candidate.subjectPosition === 'right' ? '62% 50%'
      : scene.quality.media.cropIntent === 'top-safe' ? '50% 38%'
        : '50% 50%';
  return {objectFit, objectPosition};
};

const shotFor = (candidate: AiMediaCandidate, scene: AiComposedScene): AiMediaSelection['shot'] => {
  if (candidate.kind === 'browser' || candidate.kind === 'phone' || candidate.kind === 'chart' || candidate.kind === 'diagram') return 'locked';
  if (!scene.quality.media.preferMotion) return 'locked';
  if (candidate.subjectPosition === 'left') return 'pan-right';
  if (candidate.subjectPosition === 'right') return 'pan-left';
  return scene.index % 2 ? 'drift' : 'push-in';
};

export interface MediaIntelligenceOptions {
  maxReuse?: number;
  usedCounts?: ReadonlyMap<string, number>;
  recentKinds?: readonly AiMediaCandidate['kind'][];
  recentIds?: readonly string[];
  canvasWidth?: number;
  canvasHeight?: number;
}

export const selectMediaForScene = (
  scene: AiComposedScene,
  candidates: readonly AiMediaCandidate[],
  options: MediaIntelligenceOptions = {},
): AiMediaSelection => {
  const maxReuse = options.maxReuse ?? 2;
  const ranked = candidates.map((candidate) => {
    const used = options.usedCounts?.get(candidate.id) ?? 0;
    const reusePenalty = used <= 0 ? 0 : used >= maxReuse ? 45 : used * 14;
    const quality = assessMediaQuality(scene, candidate, {
      recentKinds: options.recentKinds,
      recentIds: options.recentIds,
      canvasWidth: options.canvasWidth,
      canvasHeight: options.canvasHeight,
    });
    const score = semanticScore(scene.narration, candidate) + kindScore(scene, candidate) + readabilityScore(scene, candidate) + quality.scoreDelta - reusePenalty;
    return {candidate, score, reusePenalty, quality};
  }).sort((a, b) => b.score - a.score);

  const best = ranked[0];
  if (!best || best.score < 1 || scene.quality.media.role === 'none') {
    return {sceneIndex: scene.index, candidate: null, score: best?.score ?? 0, reason: 'No relevant media clears the usefulness threshold; keep the scene graphic/typography-led.', objectFit: 'cover', objectPosition: '50% 50%', reusePenalty: best?.reusePenalty ?? 0, shot: 'locked'};
  }
  const crop = cropFor(best.candidate, scene);
  return {
    sceneIndex: scene.index,
    candidate: best.candidate,
    score: best.score,
    reason: `Selected ${best.candidate.kind} because it best matches the scene role, narration, source/aspect quality, readability, and reuse budget${best.quality.reasons.length ? ` (${best.quality.reasons.join('; ')})` : ''}.`,
    ...crop,
    reusePenalty: best.reusePenalty,
    shot: shotFor(best.candidate, scene),
  };
};

export const planMediaSequence = (
  scenes: readonly AiComposedScene[],
  candidates: readonly AiMediaCandidate[],
  options: Omit<MediaIntelligenceOptions, 'usedCounts'> = {},
): AiMediaSelection[] => {
  const used = new Map<string, number>();
  const recentKinds: AiMediaCandidate['kind'][] = [];
  const recentIds: string[] = [];
  return scenes.map((scene) => {
    const selection = selectMediaForScene(scene, candidates, {...options, usedCounts: used, recentKinds, recentIds});
    if (selection.candidate) {
      used.set(selection.candidate.id, (used.get(selection.candidate.id) ?? 0) + 1);
      recentKinds.push(selection.candidate.kind);
      recentIds.push(selection.candidate.id);
      if (recentKinds.length > 3) recentKinds.shift();
      if (recentIds.length > 3) recentIds.shift();
    }
    return selection;
  });
};

export const mediaSequenceWarnings = (selections: readonly AiMediaSelection[]): string[] => {
  const warnings: string[] = [];
  for (let i = 1; i < selections.length; i++) {
    const current = selections[i].candidate?.id;
    const previous = selections[i - 1].candidate?.id;
    if (current && current === previous) warnings.push(`Scenes ${i} and ${i + 1} reuse media "${current}" back-to-back; use a different crop/shot or a different asset.`);
  }
  const mediaScenes = selections.filter((item) => item.candidate);
  const distinct = new Set(mediaScenes.map((item) => item.candidate?.id));
  if (mediaScenes.length >= 4 && distinct.size <= 2) warnings.push('Media variety is low for a multi-scene video; add more source/B-roll candidates when available.');
  return warnings;
};
