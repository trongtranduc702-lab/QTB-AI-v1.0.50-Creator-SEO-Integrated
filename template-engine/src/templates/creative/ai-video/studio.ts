import {AI_VIDEO_STYLE_PRESETS, getAiVideoStylePreset} from './presets';
import type {AiVideoStylePreset, CameraMove, SceneArchetype} from './types';

export type CaptionVariant = 'classic' | 'viral' | 'minimal';
export type StudioTransitionMode = 'auto' | 'soft' | 'energetic' | 'technical' | 'mixed';

export interface AiVideoTemplateStudioConfig {
  schemaVersion: 1;
  id: string;
  name: string;
  basePreset: AiVideoStylePreset;
  palette: {
    background: string;
    surface: string;
    text: string;
    muted: string;
    accent: string;
    accent2: string;
  };
  typography: {
    headlineWeight: number;
    headlineScale: number;
    captionVariant: CaptionVariant;
    captionMaxWords: number;
  };
  motion: {
    cameraIntensity: number;
    defaultCamera: CameraMove | 'auto';
    transitionMode: StudioTransitionMode;
    motionScale: number;
  };
  scenes: {
    enabled: SceneArchetype[];
    preferred: SceneArchetype[];
    maxSameArchetypeInRow: number;
  };
  media: {
    preferSourceMedia: boolean;
    allowGeneratedVisuals: boolean;
    allowBrowserFrames: boolean;
    allowPhoneFrames: boolean;
  };
}

const ARCHETYPES: SceneArchetype[] = [
  'hook', 'kinetic-text', 'data', 'comparison', 'process', 'timeline', 'device-demo',
  'source-media', 'diagram', 'montage', 'emotional-hold',
];

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const safeId = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '') || 'custom-template';
const isHex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export const createStudioConfig = (
  presetId: AiVideoStylePreset = 'cinematic',
  overrides: Partial<AiVideoTemplateStudioConfig> = {},
): AiVideoTemplateStudioConfig => {
  const preset = getAiVideoStylePreset(presetId);
  const base: AiVideoTemplateStudioConfig = {
    schemaVersion: 1,
    id: `custom-${preset.id}`,
    name: `${preset.label} Custom`,
    basePreset: preset.id,
    palette: {
      background: preset.background,
      surface: preset.surface,
      text: preset.text,
      muted: preset.muted,
      accent: preset.accent,
      accent2: preset.accent2,
    },
    typography: {
      headlineWeight: preset.headlineWeight,
      headlineScale: 1,
      captionVariant: preset.subtitleVariant,
      captionMaxWords: preset.id === 'viral' ? 5 : 7,
    },
    motion: {
      cameraIntensity: preset.cameraIntensity,
      defaultCamera: 'auto',
      transitionMode: 'auto',
      motionScale: 1,
    },
    scenes: {
      enabled: [...ARCHETYPES],
      preferred: preset.id === 'tech'
        ? ['device-demo', 'data', 'diagram', 'process']
        : preset.id === 'viral'
          ? ['hook', 'kinetic-text', 'montage', 'comparison']
          : ['hook', 'source-media', 'emotional-hold', 'montage'],
      maxSameArchetypeInRow: 2,
    },
    media: {
      preferSourceMedia: true,
      allowGeneratedVisuals: true,
      allowBrowserFrames: true,
      allowPhoneFrames: true,
    },
  };

  return normalizeStudioConfig({
    ...base,
    ...overrides,
    palette: {...base.palette, ...(overrides.palette ?? {})},
    typography: {...base.typography, ...(overrides.typography ?? {})},
    motion: {...base.motion, ...(overrides.motion ?? {})},
    scenes: {...base.scenes, ...(overrides.scenes ?? {})},
    media: {...base.media, ...(overrides.media ?? {})},
  });
};

export const normalizeStudioConfig = (input: AiVideoTemplateStudioConfig): AiVideoTemplateStudioConfig => {
  const preset = getAiVideoStylePreset(input.basePreset);
  const enabled = input.scenes.enabled.filter((item, index, all) => ARCHETYPES.includes(item) && all.indexOf(item) === index);
  const preferred = input.scenes.preferred.filter((item, index, all) => enabled.includes(item) && all.indexOf(item) === index);
  return {
    schemaVersion: 1,
    id: safeId(input.id),
    name: input.name.trim().slice(0, 80) || 'Custom AI Video',
    basePreset: preset.id,
    palette: {
      background: isHex(input.palette.background) ? input.palette.background : preset.background,
      surface: isHex(input.palette.surface) ? input.palette.surface : preset.surface,
      text: isHex(input.palette.text) ? input.palette.text : preset.text,
      muted: isHex(input.palette.muted) ? input.palette.muted : preset.muted,
      accent: isHex(input.palette.accent) ? input.palette.accent : preset.accent,
      accent2: isHex(input.palette.accent2) ? input.palette.accent2 : preset.accent2,
    },
    typography: {
      headlineWeight: Math.round(clamp(input.typography.headlineWeight, 400, 950)),
      headlineScale: clamp(input.typography.headlineScale, 0.72, 1.5),
      captionVariant: ['classic', 'viral', 'minimal'].includes(input.typography.captionVariant) ? input.typography.captionVariant : preset.subtitleVariant,
      captionMaxWords: Math.round(clamp(input.typography.captionMaxWords, 3, 10)),
    },
    motion: {
      cameraIntensity: clamp(input.motion.cameraIntensity, 0, 2),
      defaultCamera: input.motion.defaultCamera,
      transitionMode: input.motion.transitionMode,
      motionScale: clamp(input.motion.motionScale, 0, 1.75),
    },
    scenes: {
      enabled: enabled.length ? enabled : [...ARCHETYPES],
      preferred,
      maxSameArchetypeInRow: Math.round(clamp(input.scenes.maxSameArchetypeInRow, 1, 4)),
    },
    media: {
      preferSourceMedia: Boolean(input.media.preferSourceMedia),
      allowGeneratedVisuals: Boolean(input.media.allowGeneratedVisuals),
      allowBrowserFrames: Boolean(input.media.allowBrowserFrames),
      allowPhoneFrames: Boolean(input.media.allowPhoneFrames),
    },
  };
};

export const duplicateStudioConfig = (config: AiVideoTemplateStudioConfig, name?: string): AiVideoTemplateStudioConfig =>
  normalizeStudioConfig({
    ...config,
    id: `${config.id}-copy`,
    name: name?.trim() || `${config.name} Copy`,
    palette: {...config.palette},
    typography: {...config.typography},
    motion: {...config.motion},
    scenes: {enabled: [...config.scenes.enabled], preferred: [...config.scenes.preferred], maxSameArchetypeInRow: config.scenes.maxSameArchetypeInRow},
    media: {...config.media},
  });

export const exportStudioConfig = (config: AiVideoTemplateStudioConfig): string =>
  JSON.stringify(normalizeStudioConfig(config), null, 2);

export const importStudioConfig = (raw: string): AiVideoTemplateStudioConfig => {
  const parsed = JSON.parse(raw) as Partial<AiVideoTemplateStudioConfig>;
  if (!parsed || parsed.schemaVersion !== 1 || typeof parsed.basePreset !== 'string') {
    throw new Error('Unsupported AI Video Template Studio config. Expected schemaVersion 1.');
  }
  const presetId = parsed.basePreset in AI_VIDEO_STYLE_PRESETS ? parsed.basePreset as AiVideoStylePreset : 'cinematic';
  return createStudioConfig(presetId, parsed as Partial<AiVideoTemplateStudioConfig>);
};
