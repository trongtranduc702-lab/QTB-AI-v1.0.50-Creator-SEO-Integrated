import React from 'react';
import {MediaStage, type MediaStageProps} from './MediaStage';
import type {AiVideoMediaPlan, PreviewQuality} from './quality';

export interface SmartMediaStageProps extends Omit<MediaStageProps, 'type' | 'camera' | 'intensity'> {
  plan: AiVideoMediaPlan;
  quality?: PreviewQuality;
  camera?: MediaStageProps['camera'];
  intensity?: number;
}

const qualityScale: Record<PreviewQuality, number> = {draft: 0.55, balanced: 0.8, final: 1};

export const SmartMediaStage: React.FC<SmartMediaStageProps> = ({
  plan,
  quality = 'final',
  camera,
  intensity = 1,
  ...props
}) => {
  const stageType: 'image' | 'video' = plan.kind === 'video' ? 'video' : 'image';
  const autoCamera = camera ?? (plan.preferMotion ? 'push-in' : 'none');
  const objectMotion = plan.cropIntent === 'screen-readable' ? Math.min(intensity, 0.62) : intensity;
  const objectPosition = plan.cropIntent === 'top-safe' ? '50% 38%' : plan.cropIntent === 'subject-center' ? '50% 45%' : '50% 50%';
  const objectFit = plan.cropIntent === 'screen-readable' || plan.cropIntent === 'full-context' ? 'contain' : 'cover';
  return (
    <MediaStage
      {...props}
      type={stageType}
      camera={autoCamera}
      intensity={objectMotion * qualityScale[quality]}
      objectPosition={objectPosition}
      objectFit={objectFit}
    />
  );
};
