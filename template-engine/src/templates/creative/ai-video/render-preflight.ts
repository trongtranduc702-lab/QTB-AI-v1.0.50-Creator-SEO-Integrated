import type {AiMediaCandidate, AiMediaSelection} from './media-intelligence';
import type {AiComposedScene} from './scene-composer';
import type {AiVideoRenderProfile} from './render-profile';

export interface RenderPreflightIssue {
  severity: 'info' | 'warning' | 'error';
  code: string;
  message: string;
  sceneIndex?: number;
}

export interface RenderPreflightReport {
  ok: boolean;
  issues: RenderPreflightIssue[];
  estimatedComplexity: 'low' | 'medium' | 'high';
  cacheKey: string;
}

const stableHash = (input: string): string => {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
};

export const aiVideoRenderCacheKey = (
  profile: AiVideoRenderProfile,
  scenes: readonly AiComposedScene[],
  media: readonly AiMediaSelection[] = [],
): string => stableHash(JSON.stringify({
  profile: profile.id,
  scenes: scenes.map((scene) => [scene.archetype, scene.composition, scene.camera, scene.quality.transitionOut.kind, scene.narration]),
  media: media.map((selection) => [selection.candidate?.id ?? null, selection.shot, selection.objectFit, selection.objectPosition]),
}));

const assetIssues = (candidate: AiMediaCandidate, profile: AiVideoRenderProfile, sceneIndex: number): RenderPreflightIssue[] => {
  const issues: RenderPreflightIssue[] = [];
  if (candidate.kind === 'image' && candidate.width && candidate.height && Math.max(candidate.width, candidate.height) > profile.maxImageLongEdge * 1.7) {
    issues.push({severity: 'info', code: 'IMAGE_DOWNSCALE', sceneIndex, message: `Image ${candidate.id} is much larger than ${profile.label} needs; downscale before render to reduce decode cost.`});
  }
  if (candidate.kind === 'video' && candidate.height && candidate.height > profile.maxVideoHeight * 1.35) {
    issues.push({severity: 'warning', code: 'VIDEO_PROXY_RECOMMENDED', sceneIndex, message: `Video ${candidate.id} exceeds the target profile height; generate a proxy for preview/performance.`});
  }
  if (!candidate.path.trim()) issues.push({severity: 'error', code: 'MISSING_MEDIA_PATH', sceneIndex, message: `Media ${candidate.id} has no usable path.`});
  return issues;
};

export const preflightAiVideoRender = (
  profile: AiVideoRenderProfile,
  scenes: readonly AiComposedScene[],
  media: readonly AiMediaSelection[] = [],
): RenderPreflightReport => {
  const issues: RenderPreflightIssue[] = [];
  if (!scenes.length) issues.push({severity: 'error', code: 'NO_SCENES', message: 'Cannot render an AI video with no scenes.'});
  scenes.forEach((scene) => {
    if (!scene.narration.trim()) issues.push({severity: 'error', code: 'EMPTY_NARRATION', sceneIndex: scene.index, message: 'Scene narration is empty.'});
    if (scene.cameraIntensity > 1.65 && scene.archetype === 'device-demo') issues.push({severity: 'warning', code: 'UI_MOTION_TOO_HIGH', sceneIndex: scene.index, message: 'Device-demo camera intensity may reduce UI readability.'});
    if (scene.quality.pacing.suggestedSeconds < 1.4) issues.push({severity: 'warning', code: 'SCENE_TOO_SHORT', sceneIndex: scene.index, message: 'Scene may cut before the visual can register.'});
  });
  media.forEach((selection) => { if (selection.candidate) issues.push(...assetIssues(selection.candidate, profile, selection.sceneIndex)); });
  const movingMedia = media.filter((item) => item.shot !== 'locked').length;
  const energetic = scenes.filter((scene) => scene.quality.pacing.cutCadence === 'fast').length;
  const score = scenes.length + movingMedia * 1.3 + energetic * .6 + (profile.fps === 60 ? 4 : 0);
  const estimatedComplexity: RenderPreflightReport['estimatedComplexity'] = score >= 18 ? 'high' : score >= 9 ? 'medium' : 'low';
  return {ok: !issues.some((issue) => issue.severity === 'error'), issues, estimatedComplexity, cacheKey: aiVideoRenderCacheKey(profile, scenes, media)};
};
