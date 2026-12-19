import React from 'react';
import {AbsoluteFill} from 'remotion';
import type {AiComposedScene} from './scene-composer';
import {KineticHeadline} from './KineticHeadline';

export interface SceneRecipeProps {
  scene: AiComposedScene;
  headline: string;
  accent?: string;
  children?: React.ReactNode;
}

export const SceneRecipe: React.FC<SceneRecipeProps> = ({scene, headline, accent = '#8B5CF6', children}) => {
  const mediaLed = ['media-fullbleed', 'media-split', 'montage-grid', 'device-frame'].includes(scene.composition);
  return (
    <AbsoluteFill style={{display: 'flex', justifyContent: mediaLed ? 'flex-end' : 'center', padding: '110px 72px 180px'}}>
      {children}
      <div style={{position: 'relative', zIndex: 3, maxWidth: mediaLed ? 760 : 900}}>
        <KineticHeadline text={headline} accent={accent} emphasis={scene.quality.emphasisWords} />
      </div>
    </AbsoluteFill>
  );
};
