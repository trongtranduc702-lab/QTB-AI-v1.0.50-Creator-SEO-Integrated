import {directAiVideoScene} from './director';
import {getAiVideoStylePreset} from './presets';
import {
  extractEmphasisWords,
  planMedia,
  planPacing,
  planTransition,
  type AiVideoQualityPlan,
} from './quality';
import type {AiVideoStylePreset, SceneArchetype} from './types';

export interface PlannedNarrationScene {
  narration: string;
  archetype?: SceneArchetype;
}

export const planAiVideoQuality = (
  scenes: readonly PlannedNarrationScene[],
  presetId: AiVideoStylePreset = 'cinematic',
): AiVideoQualityPlan[] => {
  const preset = getAiVideoStylePreset(presetId);
  const archetypes = scenes.map(
    (scene, index) => scene.archetype ?? directAiVideoScene(scene.narration, index).archetype,
  );

  return scenes.map((scene, index) => ({
    archetype: archetypes[index],
    pacing: planPacing(scene.narration, archetypes[index], preset),
    media: planMedia(scene.narration, archetypes[index]),
    transitionOut: planTransition(archetypes[index], archetypes[index + 1], preset, index),
    emphasisWords: extractEmphasisWords(scene.narration),
  }));
};

export const sceneVariationWarnings = (
  plans: readonly AiVideoQualityPlan[],
): string[] => {
  const warnings: string[] = [];
  const counts = new Map<SceneArchetype, number>();
  const repeatedArchetypes = new Set<SceneArchetype>();

  for (const plan of plans) {
    counts.set(plan.archetype, (counts.get(plan.archetype) ?? 0) + 1);
  }

  for (let i = 2; i < plans.length; i++) {
    const current = plans[i];
    const previous = plans[i - 1];
    const beforePrevious = plans[i - 2];

    if (
      current.archetype === previous.archetype &&
      previous.archetype === beforePrevious.archetype
    ) {
      repeatedArchetypes.add(current.archetype);
      warnings.push(
        'Scenes ' + (i - 1) + '-' + (i + 1) +
        ' repeat archetype "' + current.archetype +
        '" three times; redesign at least one scene.',
      );
    }

    const transition = current.transitionOut.kind;
    if (
      transition !== 'fade' &&
      transition === previous.transitionOut.kind &&
      transition === beforePrevious.transitionOut.kind
    ) {
      warnings.push(
        'Scenes ' + (i - 1) + '-' + (i + 1) +
        ' reuse transition "' + transition +
        '" three times; vary motion language.',
      );
    }
  }

  for (const [archetype, count] of counts) {
    if (count >= 3 && !repeatedArchetypes.has(archetype)) {
      warnings.push(
        'Archetype "' + archetype + '" appears ' + count +
        ' times; vary the visual composition before export.',
      );
    }
  }

  if (plans.length >= 4 && counts.size < 3) {
    warnings.push(
      'Video uses fewer than 3 distinct scene archetypes; ' +
      'increase visual variety when narration permits.',
    );
  }

  return warnings;
};
