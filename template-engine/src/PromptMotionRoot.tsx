import React from 'react';
import {CalculateMetadataFunction, Composition, registerRoot} from 'remotion';
import {PromptMotionVideo, type PromptMotionProps} from './PromptMotion';

const defaultProps: PromptMotionProps = {
  plan: {
    title: 'Một ý tưởng mới',
    scenes: [{kind: 'title', kicker: 'MOTION GRAPHICS', headline: 'Biến ý tưởng thành chuyển động', body: 'Tạo một video ngắn bằng Remotion.', items: [], metric: '', unit: '', attribution: '', chartValues: [], chartLabels: [], durationFrames: 120}],
  },
  theme: 'neon',
  ratio: '9:16',
};

const calculateMetadata: CalculateMetadataFunction<PromptMotionProps> = ({props}) => {
  const scenes = Array.isArray(props.plan?.scenes) ? props.plan.scenes : [];
  return {
    durationInFrames: Math.max(24, scenes.reduce((total, scene) => total + Math.max(24, Math.round(scene.durationFrames || 30)), 0)),
    width: props.ratio === '16:9' ? 1280 : 1080,
    height: props.ratio === '16:9' ? 720 : 1920,
    props,
  };
};

const Root: React.FC = () => (
  <Composition
    id="PromptMotion"
    component={PromptMotionVideo}
    durationInFrames={120}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={defaultProps}
    calculateMetadata={calculateMetadata}
  />
);

registerRoot(Root);
