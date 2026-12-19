import type {AiComposedScene} from './scene-composer';
import type {AiVideoStylePreset} from './types';

export type MusicEnergy = 'ambient' | 'steady' | 'driving' | 'dramatic';
export type SfxCue = 'none' | 'impact' | 'whoosh' | 'tick' | 'rise' | 'soft-hit';

export interface SceneAudioDirection {
  sceneIndex: number;
  musicEnergy: MusicEnergy;
  targetMusicDb: number;
  voiceDuckDb: number;
  prePauseMs: number;
  postPauseMs: number;
  sfx: SfxCue;
  sfxOffsetMs: number;
  reason: string;
}

const energyFor = (scene: AiComposedScene, preset: AiVideoStylePreset): MusicEnergy => {
  if (scene.archetype === 'hook') return preset === 'viral' ? 'driving' : 'dramatic';
  if (['data', 'comparison', 'process', 'timeline'].includes(scene.archetype)) return preset === 'cinematic' ? 'steady' : 'driving';
  if (scene.archetype === 'emotional-hold') return 'ambient';
  return preset === 'viral' ? 'driving' : 'steady';
};

const sfxFor = (scene: AiComposedScene): SfxCue => {
  if (scene.archetype === 'hook') return 'impact';
  if (scene.archetype === 'data') return 'soft-hit';
  if (scene.archetype === 'process' || scene.archetype === 'timeline') return 'tick';
  if (scene.quality.transitionOut.kind.startsWith('wipe') || scene.quality.transitionOut.kind.startsWith('slide')) return 'whoosh';
  if (scene.quality.transitionOut.kind.startsWith('flip')) return 'rise';
  return 'none';
};

export const directSceneAudio = (scene: AiComposedScene, preset: AiVideoStylePreset): SceneAudioDirection => {
  const energy = energyFor(scene, preset);
  const sfx = sfxFor(scene);
  const musicDb = energy === 'ambient' ? -24 : energy === 'steady' ? -20 : energy === 'driving' ? -17 : -18;
  const pause = scene.archetype === 'emotional-hold' ? 260 : scene.archetype === 'hook' ? 80 : 120;
  return {
    sceneIndex: scene.index,
    musicEnergy: energy,
    targetMusicDb: musicDb,
    voiceDuckDb: preset === 'viral' ? -7 : -9,
    prePauseMs: scene.index === 0 ? 0 : pause,
    postPauseMs: scene.archetype === 'emotional-hold' ? 320 : 90,
    sfx,
    sfxOffsetMs: sfx === 'impact' ? 0 : -60,
    reason: `Audio follows ${scene.archetype} meaning and ${preset} pacing; voice remains the priority over music/SFX.`,
  };
};

export const planAiVideoAudio = (scenes: readonly AiComposedScene[], preset: AiVideoStylePreset): SceneAudioDirection[] => scenes.map((scene) => directSceneAudio(scene, preset));

export const audioDirectionWarnings = (plan: readonly SceneAudioDirection[]): string[] => {
  const warnings: string[] = [];
  for (let i = 1; i < plan.length; i++) {
    if (plan[i].sfx !== 'none' && plan[i - 1].sfx !== 'none' && plan[i].prePauseMs < 100) warnings.push(`Scenes ${i}–${i + 1} stack SFX tightly; consider dropping one cue.`);
  }
  if (plan.filter((item) => item.musicEnergy === 'driving').length === plan.length && plan.length >= 5) warnings.push('Music energy never breathes; insert at least one steady/ambient section for contrast.');
  return warnings;
};
