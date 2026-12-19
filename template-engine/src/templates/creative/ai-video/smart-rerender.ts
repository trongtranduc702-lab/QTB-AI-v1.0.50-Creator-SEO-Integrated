import type {AiMediaSelection} from './media-intelligence';
import type {AiComposedScene} from './scene-composer';

export type SceneRenderFingerprint = {
  sceneIndex: number;
  fingerprint: string;
};

export interface SmartRerenderPlan {
  renderSceneIndexes: number[];
  reuseSceneIndexes: number[];
  invalidateFromSceneIndex: number | null;
  reasonByScene: Record<number, string>;
}

const stableHash = (input: string): string => {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) { h ^= input.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
};

export const fingerprintAiVideoScenes = (
  scenes: readonly AiComposedScene[],
  media: readonly AiMediaSelection[] = [],
  options: {extraFingerprintByScene?: ReadonlyMap<number, string>} = {},
): SceneRenderFingerprint[] => {
  const mediaByScene = new Map(media.map((item) => [item.sceneIndex, item]));
  return scenes.map((scene) => {
    const selected = mediaByScene.get(scene.index);
    const payload = {
      narration: scene.narration,
      archetype: scene.archetype,
      composition: scene.composition,
      camera: scene.camera,
      cameraIntensity: scene.cameraIntensity,
      transition: scene.quality.transitionOut,
      pacing: scene.quality.pacing,
      media: selected ? [selected.candidate?.id ?? null, selected.shot, selected.objectFit, selected.objectPosition] : null,
      extra: options.extraFingerprintByScene?.get(scene.index) ?? null,
    };
    return {sceneIndex: scene.index, fingerprint: stableHash(JSON.stringify(payload))};
  });
};

export const planSmartRerender = (
  previous: readonly SceneRenderFingerprint[],
  next: readonly SceneRenderFingerprint[],
  options: {transitionOverlap?: boolean} = {},
): SmartRerenderPlan => {
  const old = new Map(previous.map((item) => [item.sceneIndex, item.fingerprint]));
  const changed = new Set<number>();
  for (const item of next) if (old.get(item.sceneIndex) !== item.fingerprint) changed.add(item.sceneIndex);
  for (const item of previous) if (!next.some((nextItem) => nextItem.sceneIndex === item.sceneIndex)) changed.add(item.sceneIndex);
  if (options.transitionOverlap !== false) {
    for (const index of [...changed]) {
      if (index > 0) changed.add(index - 1);
      if (next.some((item) => item.sceneIndex === index + 1)) changed.add(index + 1);
    }
  }
  const renderSceneIndexes = [...changed].filter((index) => next.some((item) => item.sceneIndex === index)).sort((a, b) => a - b);
  const reuseSceneIndexes = next.map((item) => item.sceneIndex).filter((index) => !changed.has(index));
  const reasonByScene: Record<number, string> = {};
  for (const index of renderSceneIndexes) reasonByScene[index] = old.has(index) && next.some((item) => item.sceneIndex === index && old.get(index) !== item.fingerprint)
    ? 'Scene fingerprint changed or is adjacent to a changed transition boundary.'
    : 'Scene is new or affected by timeline adjacency.';
  return {renderSceneIndexes, reuseSceneIndexes, invalidateFromSceneIndex: renderSceneIndexes.length ? Math.min(...renderSceneIndexes) : null, reasonByScene};
};

export const estimateRerenderSavings = (plan: SmartRerenderPlan, totalScenes: number): number => totalScenes <= 0 ? 0 : Math.max(0, Math.min(100, Math.round(plan.reuseSceneIndexes.length / totalScenes * 100)));
