import type {AiVideoProductionPlan} from './production-plan';

export type CreatorPreviewMode = 'draft' | 'balanced' | 'final';
export type CreatorPanelTab = 'storyboard' | 'qa' | 'media' | 'audio' | 'render';

export interface CreatorProductionSceneRow {
  sceneIndex: number;
  title: string;
  archetype: string;
  composition: string;
  qaScore: number;
  mediaLabel: string;
  audioEnergy: string;
  needsAttention: boolean;
}

export interface CreatorProductionControlModel {
  previewMode: CreatorPreviewMode;
  activeTab: CreatorPanelTab;
  overallScore: number;
  readyForFinalRender: boolean;
  attentionCount: number;
  rows: CreatorProductionSceneRow[];
}

const headline = (narration: string) => narration.trim().split(/\s+/).slice(0, 8).join(' ');

export const buildProductionControlModel = (
  plan: AiVideoProductionPlan,
  previewMode: CreatorPreviewMode = 'balanced',
  activeTab: CreatorPanelTab = 'storyboard',
): CreatorProductionControlModel => {
  const qa = new Map(plan.storyboardQa.sceneScores.map((item) => [item.sceneIndex, item]));
  const media = new Map(plan.media.map((item) => [item.sceneIndex, item]));
  const audio = new Map(plan.audio.map((item) => [item.sceneIndex, item]));
  const rows = plan.scenes.map((scene) => {
    const score = qa.get(scene.index);
    const selected = media.get(scene.index);
    const audioDirection = audio.get(scene.index);
    return {
      sceneIndex: scene.index,
      title: headline(scene.narration) || `Scene ${scene.index + 1}`,
      archetype: scene.archetype,
      composition: scene.composition,
      qaScore: score?.total ?? 0,
      mediaLabel: selected?.candidate?.sourceLabel ?? selected?.candidate?.id ?? scene.quality.media.role,
      audioEnergy: audioDirection?.musicEnergy ?? 'medium',
      needsAttention: (score?.total ?? 0) < 78 || Boolean(score?.issues.length),
    };
  });
  return {
    previewMode,
    activeTab,
    overallScore: plan.storyboardQa.score,
    readyForFinalRender: plan.readyForFinalRender,
    attentionCount: rows.filter((row) => row.needsAttention).length,
    rows,
  };
};
