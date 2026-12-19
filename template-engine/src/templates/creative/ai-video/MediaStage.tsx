import {Video} from '@remotion/media';
import React from 'react';
import {Img, interpolate, staticFile, useCurrentFrame} from 'remotion';
import {CameraMotion} from './CameraMotion';
import type {CameraMove} from './types';

export interface MediaStageProps {
  src: string;
  type?: 'image' | 'video';
  durationInFrames: number;
  camera?: CameraMove;
  intensity?: number;
  muted?: boolean;
  overlay?: string;
  borderRadius?: number;
  objectPosition?: string;
  objectFit?: 'cover' | 'contain';
}

export const MediaStage: React.FC<MediaStageProps> = ({
  src, type = 'image', durationInFrames, camera = 'push-in', intensity = 1,
  muted = true, overlay = 'linear-gradient(180deg, rgba(0,0,0,.04), rgba(0,0,0,.35))', borderRadius = 28,
  objectPosition = '50% 50%', objectFit = 'cover',
}) => {
  const frame = useCurrentFrame();
  const reveal = interpolate(frame, [0, 12], [0, 1], {extrapolateRight: 'clamp'});
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', borderRadius, opacity: reveal}}>
      <CameraMotion move={camera} durationInFrames={durationInFrames} intensity={intensity}>
        {type === 'video' ? (
          <Video src={staticFile(src)} muted={muted} style={{width: '100%', height: '100%', objectFit, objectPosition}} />
        ) : (
          <Img src={staticFile(src)} style={{width: '100%', height: '100%', objectFit, objectPosition}} />
        )}
      </CameraMotion>
      <div style={{position: 'absolute', inset: 0, background: overlay}} />
    </div>
  );
};
