import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {cameraStyleAtFrame, transitionStyleAtFrame} from './cameraMath';
import type {CameraDirection, MotionMode, SceneTransition} from './types';

export const CameraDirector: React.FC<{
  camera: CameraDirection;
  motionMode: MotionMode;
  transition: SceneTransition;
  durationInFrames: number;
  children: React.ReactNode;
}> = ({camera, motionMode, transition, durationInFrames, children}) => {
  const frame = useCurrentFrame();
  const cameraStyle = cameraStyleAtFrame({frame, durationInFrames, camera, motionMode});
  const transitionStyle = transitionStyleAtFrame({frame, durationInFrames, transition});
  return (
    <AbsoluteFill style={{opacity: transitionStyle.opacity, transform: transitionStyle.transform, filter: transitionStyle.filter}}>
      <AbsoluteFill style={{...cameraStyle, willChange: 'transform, filter'}}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};
