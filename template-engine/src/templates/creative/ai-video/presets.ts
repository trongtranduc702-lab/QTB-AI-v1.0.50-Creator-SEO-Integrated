import type {AiVideoStylePreset, AiVideoStyleTokens} from './types';

export const AI_VIDEO_STYLE_PRESETS: Record<AiVideoStylePreset, AiVideoStyleTokens> = {
  cinematic: {
    id: 'cinematic', label: 'Cinematic', background: '#05070D', surface: '#101522', text: '#F8FAFC', muted: '#A8B0C0',
    accent: '#8B5CF6', accent2: '#F97316', headlineWeight: 800, radius: 28, cameraIntensity: 1.15,
    subtitleVariant: 'minimal', transitionBias: 'soft',
  },
  tech: {
    id: 'tech', label: 'Tech', background: '#030712', surface: '#0B1220', text: '#F8FAFC', muted: '#94A3B8',
    accent: '#22D3EE', accent2: '#60A5FA', headlineWeight: 800, radius: 20, cameraIntensity: 0.9,
    subtitleVariant: 'classic', transitionBias: 'technical',
  },
  viral: {
    id: 'viral', label: 'Social Viral', background: '#09090B', surface: '#18181B', text: '#FFFFFF', muted: '#D4D4D8',
    accent: '#FACC15', accent2: '#FB7185', headlineWeight: 900, radius: 24, cameraIntensity: 1.3,
    subtitleVariant: 'viral', transitionBias: 'energetic',
  },
  editorial: {
    id: 'editorial', label: 'Editorial', background: '#F4F1EA', surface: '#FFFFFF', text: '#111827', muted: '#6B7280',
    accent: '#DC2626', accent2: '#1D4ED8', headlineWeight: 800, radius: 10, cameraIntensity: 0.65,
    subtitleVariant: 'minimal', transitionBias: 'mixed',
  },
  minimal: {
    id: 'minimal', label: 'Minimal', background: '#080A0F', surface: '#111318', text: '#F8FAFC', muted: '#9CA3AF',
    accent: '#E5E7EB', accent2: '#6B7280', headlineWeight: 700, radius: 18, cameraIntensity: 0.45,
    subtitleVariant: 'minimal', transitionBias: 'soft',
  },
  pixel: {
    id: 'pixel', label: 'Pixel', background: '#050816', surface: '#0C1425', text: '#F8FAFC', muted: '#A5B4C9',
    accent: '#45D9FF', accent2: '#F8C24E', headlineWeight: 800, radius: 4, cameraIntensity: 0.7,
    subtitleVariant: 'classic', transitionBias: 'technical',
  },
};

export const getAiVideoStylePreset = (id?: string): AiVideoStyleTokens =>
  AI_VIDEO_STYLE_PRESETS[(id as AiVideoStylePreset) in AI_VIDEO_STYLE_PRESETS ? (id as AiVideoStylePreset) : 'cinematic'];
