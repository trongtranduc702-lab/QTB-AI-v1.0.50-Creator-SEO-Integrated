import type {AiMediaSelection} from './media-intelligence';
import type {AiComposedScene, SceneComposition} from './scene-composer';

export type StoryboardQaDimension = 'hook' | 'visual-variety' | 'media-relevance' | 'text-density' | 'pacing' | 'continuity';

export interface StoryboardSceneScore {
  sceneIndex: number;
  total: number;
  dimensions: Record<StoryboardQaDimension, number>;
  issues: string[];
  suggestions: string[];
}

export interface StoryboardQaReport {
  score: number;
  passed: boolean;
  sceneScores: StoryboardSceneScore[];
  issues: string[];
  autoImproveCandidates: number[];
}

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
const words = (value: string) => value.trim().split(/\s+/).filter(Boolean).length;

const scoreScene = (
  scene: AiComposedScene,
  media: AiMediaSelection | undefined,
  previous: AiComposedScene | undefined,
): StoryboardSceneScore => {
  const narrationWords = words(scene.narration);
  const hook = scene.index === 0
    ? (scene.archetype === 'hook' ? 100 : scene.quality.pacing.suggestedSeconds <= 3.2 ? 82 : 58)
    : 86;
  const visualVariety = previous
    ? (previous.composition === scene.composition ? 52 : previous.dominantElement === scene.dominantElement ? 74 : 96)
    : 95;
  const mediaRelevance = scene.quality.media.role === 'none'
    ? 92
    : media?.candidate ? clamp(65 + Math.min(35, media.score)) : 52;
  const densityLimit = scene.archetype === 'hook' ? 12 : 24;
  const textDensity = narrationWords <= densityLimit ? 94 : clamp(94 - (narrationWords - densityLimit) * 3.4);
  const seconds = scene.quality.pacing.suggestedSeconds;
  const pacing = seconds < 1.4 ? 48 : seconds > 9 ? 62 : seconds > 7 ? 78 : 94;
  const continuity = previous && previous.quality.transitionOut.durationInFrames <= 12 && scene.quality.pacing.cutCadence === 'slow' ? 72 : 92;
  const dimensions = {hook, 'visual-variety': visualVariety, 'media-relevance': mediaRelevance, 'text-density': textDensity, pacing, continuity};
  const total = clamp(Object.values(dimensions).reduce((a, b) => a + b, 0) / 6);
  const issues: string[] = [];
  const suggestions: string[] = [];
  if (hook < 70) { issues.push('Opening scene is not visually decisive enough for a short-form hook.'); suggestions.push('Use a hook archetype, a single dominant phrase, or a source-media reveal inside the first 1–3 seconds.'); }
  if (visualVariety < 65) { issues.push('Composition repeats the previous scene too closely.'); suggestions.push('Switch dominant element or composition before changing decorative styling.'); }
  if (mediaRelevance < 65) { issues.push('Scene asks for media but no sufficiently relevant asset is selected.'); suggestions.push('Use better tagged B-roll/source evidence or fall back to a purposeful graphic scene.'); }
  if (textDensity < 70) { issues.push('Narration/text density is high for the planned visual duration.'); suggestions.push('Split the idea or shorten on-screen copy; narration can remain richer than visible text.'); }
  if (pacing < 70) { issues.push('Scene duration is outside the comfortable visual registration range.'); suggestions.push('Retune the cut point or simplify the visual so the viewer can parse it.'); }
  return {sceneIndex: scene.index, total, dimensions, issues, suggestions};
};

export const auditStoryboard = (
  scenes: readonly AiComposedScene[],
  media: readonly AiMediaSelection[] = [],
): StoryboardQaReport => {
  const mediaByScene = new Map(media.map((item) => [item.sceneIndex, item]));
  const sceneScores = scenes.map((scene, index) => scoreScene(scene, mediaByScene.get(scene.index), scenes[index - 1]));
  const score = sceneScores.length ? clamp(sceneScores.reduce((sum, item) => sum + item.total, 0) / sceneScores.length) : 0;
  const issues = sceneScores.flatMap((item) => item.issues.map((issue) => `Scene ${item.sceneIndex + 1}: ${issue}`));
  const autoImproveCandidates = sceneScores.filter((item) => item.total < 78).map((item) => item.sceneIndex);
  return {score, passed: scenes.length > 0 && score >= 78 && !sceneScores.some((item) => item.total < 55), sceneScores, issues, autoImproveCandidates};
};

const alternateComposition = (scene: AiComposedScene, previous?: AiComposedScene): SceneComposition => {
  if (!previous || previous.composition !== scene.composition) return scene.composition;
  if (scene.dominantElement === 'media') return 'hero-typography';
  if (scene.archetype === 'data') return 'chart-stage';
  if (scene.archetype === 'device-demo') return 'media-split';
  return 'media-split';
};

export const autoImproveStoryboard = (
  scenes: readonly AiComposedScene[],
  report: StoryboardQaReport,
): AiComposedScene[] => {
  const weak = new Set(report.autoImproveCandidates);
  return scenes.map((scene, index) => {
    if (!weak.has(scene.index)) return scene;
    const previous = scenes[index - 1];
    const composition = alternateComposition(scene, previous);
    const isOpening = scene.index === 0;
    return {
      ...scene,
      archetype: isOpening ? 'hook' : scene.archetype,
      composition,
      headlineMaxWords: Math.min(scene.headlineMaxWords, isOpening ? 7 : 9),
      cameraIntensity: scene.archetype === 'device-demo' ? Math.min(scene.cameraIntensity, .9) : scene.cameraIntensity,
      visualInstruction: `${scene.visualInstruction} QA improvement: keep one dominant visual idea and avoid repeating the previous composition.`,
      motionInstruction: `${scene.motionInstruction} QA improvement: preserve readability before adding motion.`,
    };
  });
};
