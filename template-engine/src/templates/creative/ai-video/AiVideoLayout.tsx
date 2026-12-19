import React from 'react';
import {AbsoluteFill} from 'remotion';
import {FreeStyleLayout, type FreeStyleLayoutProps} from '../free-style/Layout';
import {getAiVideoStylePreset} from './presets';
import type {AiVideoStylePreset} from './types';

export interface AiVideoLayoutProps extends Omit<FreeStyleLayoutProps, 'background' | 'subtitleAccent' | 'subtitleVariant'> {
  preset?: AiVideoStylePreset;
  background?: string;
  previewQuality?: 'draft' | 'balanced' | 'final';
}

export const AiVideoLayout: React.FC<AiVideoLayoutProps> = ({
  preset = 'cinematic',
  background,
  previewQuality = 'final',
  children,
  ...props
}) => {
  const style = getAiVideoStylePreset(preset);
  return (
    <FreeStyleLayout
      {...props}
      background={background ?? style.background}
      subtitleAccent={style.accent}
      subtitleVariant={style.subtitleVariant}
      subtitlePlate={style.subtitleVariant === 'viral'}
      subtitleMaxWords={props.subtitleMaxWords ?? (style.subtitleVariant === 'viral' ? 5 : 7)}
    >
      <AbsoluteFill style={{color: style.text, overflow: 'hidden', filter: previewQuality === 'draft' ? 'saturate(.9)' : undefined}}>
        {children}
      </AbsoluteFill>
    </FreeStyleLayout>
  );
};
