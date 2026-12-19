import type {AiComposedScene} from './scene-composer';
import type {AiVideoTemplateStudioConfig} from './studio';

export interface VisualIdentityTokenSet {
  fontFamily: string;
  headlineWeight: number;
  palette: string[];
  radius: number;
  captionVariant: string;
  motionScale: number;
}

export interface SceneConsistencyDirection {
  sceneIndex: number;
  keep: Array<'font' | 'palette' | 'radius' | 'caption' | 'motion-language'>;
  vary: Array<'composition' | 'dominant-element' | 'camera-direction' | 'media-shot'>;
  accentSlot: number;
  reason: string;
}

export const visualIdentityFromStudio = (studio: AiVideoTemplateStudioConfig): VisualIdentityTokenSet => ({
  fontFamily: 'inherit',
  headlineWeight: studio.typography.headlineWeight,
  palette: [studio.palette.background, studio.palette.surface, studio.palette.text, studio.palette.accent, studio.palette.accent2],
  radius: 18,
  captionVariant: studio.typography.captionVariant,
  motionScale: studio.motion.motionScale,
});

export const planVisualConsistency = (scenes: readonly AiComposedScene[], studio: AiVideoTemplateStudioConfig): SceneConsistencyDirection[] => scenes.map((scene, index) => ({
  sceneIndex: scene.index,
  keep: ['font', 'palette', 'radius', 'caption', 'motion-language'],
  vary: ['composition', 'dominant-element', 'camera-direction', 'media-shot'],
  accentSlot: (index + (scene.archetype === 'hook' ? 1 : 0)) % 2,
  reason: 'Keep brand/style tokens stable while varying semantic layout and shot language so the video feels cohesive without becoming repetitive.',
}));

export const consistencyWarnings = (scenes: readonly AiComposedScene[]): string[] => {
  const warnings: string[] = [];
  for (let i = 2; i < scenes.length; i++) {
    const trio = scenes.slice(i - 2, i + 1);
    if (new Set(trio.map((scene) => scene.composition)).size === 1) warnings.push(`Scenes ${i - 1}–${i + 1} repeat composition ${scenes[i].composition}; vary structure while keeping identity tokens stable.`);
    if (new Set(trio.map((scene) => scene.camera)).size === 1 && scenes[i].camera !== 'none') warnings.push(`Scenes ${i - 1}–${i + 1} repeat camera move ${scenes[i].camera}; alternate direction/intensity.`);
  }
  return warnings;
};
