import type {PreviewQuality} from './quality';

export type RenderProfileId = 'preview-fast' | 'preview-balanced' | 'final-social' | 'final-master';

export interface AiVideoRenderProfile {
  id: RenderProfileId;
  label: string;
  previewQuality: PreviewQuality;
  fps: 24 | 30 | 60;
  videoBitrateMbps: number;
  maxImageLongEdge: number;
  maxVideoHeight: number;
  motionScale: number;
  blurScale: number;
  particleScale: number;
  preloadFrames: number;
  concurrencyHint: number;
}

export const AI_VIDEO_RENDER_PROFILES: Record<RenderProfileId, AiVideoRenderProfile> = {
  'preview-fast': {
    id: 'preview-fast', label: 'Preview Fast', previewQuality: 'draft', fps: 24, videoBitrateMbps: 4,
    maxImageLongEdge: 1440, maxVideoHeight: 720, motionScale: .62, blurScale: .35, particleScale: .45, preloadFrames: 6, concurrencyHint: 4,
  },
  'preview-balanced': {
    id: 'preview-balanced', label: 'Preview Balanced', previewQuality: 'balanced', fps: 30, videoBitrateMbps: 7,
    maxImageLongEdge: 1920, maxVideoHeight: 1080, motionScale: .82, blurScale: .7, particleScale: .72, preloadFrames: 10, concurrencyHint: 3,
  },
  'final-social': {
    id: 'final-social', label: 'Final Social', previewQuality: 'final', fps: 30, videoBitrateMbps: 12,
    maxImageLongEdge: 2560, maxVideoHeight: 1920, motionScale: 1, blurScale: 1, particleScale: 1, preloadFrames: 15, concurrencyHint: 2,
  },
  'final-master': {
    id: 'final-master', label: 'Final Master', previewQuality: 'final', fps: 60, videoBitrateMbps: 22,
    maxImageLongEdge: 3840, maxVideoHeight: 2160, motionScale: 1, blurScale: 1, particleScale: 1, preloadFrames: 20, concurrencyHint: 1,
  },
};

export const getAiVideoRenderProfile = (id: RenderProfileId = 'final-social'): AiVideoRenderProfile => AI_VIDEO_RENDER_PROFILES[id];
