import React from 'react';
import {interpolate, useCurrentFrame} from 'remotion';
import type {CameraMove} from './types';

export interface CameraMotionProps {
  children: React.ReactNode;
  move?: CameraMove;
  durationInFrames: number;
  intensity?: number;
}

export const CameraMotion: React.FC<CameraMotionProps> = ({
  children,
  move = 'none',
  durationInFrames,
  intensity = 1,
}) => {
  const frame = useCurrentFrame();
  const p = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp',
  });
  const d = 22 * intensity;
  const zoom = 0.055 * intensity;
  let x = 0; let y = 0; let scale = 1;
  if (move === 'push-in') scale = 1 + zoom * p;
  if (move === 'pull-out') scale = 1 + zoom * (1 - p);
  if (move === 'pan-left') x = d * (1 - 2 * p);
  if (move === 'pan-right') x = -d * (1 - 2 * p);
  if (move === 'pan-up') y = d * (1 - 2 * p);
  if (move === 'pan-down') y = -d * (1 - 2 * p);
  if (move === 'drift') {
    x = Math.sin(p * Math.PI * 1.2) * d * 0.55;
    y = Math.cos(p * Math.PI) * d * 0.32;
    scale = 1 + zoom * 0.55 * p;
  }
  return (
    <div style={{position: 'absolute', inset: -32, transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`, transformOrigin: 'center'}}>
      {children}
    </div>
  );
};
