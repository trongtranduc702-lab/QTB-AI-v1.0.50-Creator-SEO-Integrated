export type AiVideoStylePreset =
  | 'cinematic'
  | 'tech'
  | 'viral'
  | 'editorial'
  | 'minimal'
  | 'pixel';

export type SceneArchetype =
  | 'hook'
  | 'kinetic-text'
  | 'data'
  | 'comparison'
  | 'process'
  | 'timeline'
  | 'device-demo'
  | 'source-media'
  | 'diagram'
  | 'montage'
  | 'emotional-hold';

export type CameraMove =
  | 'none'
  | 'push-in'
  | 'pull-out'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up'
  | 'pan-down'
  | 'drift';

export interface AiVideoSceneDirection {
  archetype: SceneArchetype;
  camera: CameraMove;
  energy: 'low' | 'medium' | 'high';
  reason: string;
}

export interface AiVideoStyleTokens {
  id: AiVideoStylePreset;
  label: string;
  background: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  accent2: string;
  headlineWeight: number;
  radius: number;
  cameraIntensity: number;
  subtitleVariant: 'classic' | 'viral' | 'minimal';
  transitionBias: 'soft' | 'energetic' | 'technical' | 'mixed';
}
