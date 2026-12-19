import {Easing, interpolate} from 'remotion';
import type {CameraDirection, MotionMode, SceneTransition} from './types';

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const MODE_POWER: Record<MotionMode, number> = {
  clean: 0.55,
  dynamic: 1,
  cinematic: 0.78,
  viral: 1.28,
};

export type CameraFrameStyle = {
  transform: string;
  transformOrigin: string;
  filter?: string;
};

export const cameraStyleAtFrame = ({
  frame,
  durationInFrames,
  camera,
  motionMode,
}: {
  frame: number;
  durationInFrames: number;
  camera: CameraDirection;
  motionMode: MotionMode;
}): CameraFrameStyle => {
  const duration = Math.max(1, durationInFrames - 1);
  const t = clamp01(frame / duration);
  const eased = Easing.bezier(0.33, 0, 0.2, 1)(t);
  const power = MODE_POWER[motionMode] * Math.min(1.5, Math.max(0.15, camera.intensity ?? 0.72));
  let x = 0;
  let y = 0;
  let scale = 1;
  let rotate = 0;
  let blur = 0;

  switch (camera.move) {
    case 'push_in':
      scale = 1 + eased * 0.12 * power;
      break;
    case 'pull_out':
      scale = 1 + (1 - eased) * 0.12 * power;
      break;
    case 'pan_left':
      scale = 1 + 0.075 * power;
      x = interpolate(eased, [0, 1], [42 * power, -42 * power]);
      break;
    case 'pan_right':
      scale = 1 + 0.075 * power;
      x = interpolate(eased, [0, 1], [-42 * power, 42 * power]);
      break;
    case 'tilt_up':
      scale = 1 + 0.07 * power;
      y = interpolate(eased, [0, 1], [44 * power, -34 * power]);
      break;
    case 'tilt_down':
      scale = 1 + 0.07 * power;
      y = interpolate(eased, [0, 1], [-34 * power, 44 * power]);
      break;
    case 'tracking':
      scale = 1 + eased * 0.07 * power;
      x = Math.sin(t * Math.PI * 1.35) * 24 * power;
      y = Math.sin(t * Math.PI * 0.8) * 10 * power;
      break;
    case 'parallax':
      scale = 1 + 0.06 * power;
      x = Math.sin(t * Math.PI) * 30 * power;
      y = interpolate(eased, [0, 1], [18 * power, -18 * power]);
      break;
    case 'handheld':
      scale = 1 + 0.035 * power;
      x = (Math.sin(frame * 0.63) + Math.sin(frame * 0.17) * 0.5) * 3.2 * power;
      y = (Math.cos(frame * 0.51) + Math.sin(frame * 0.23) * 0.45) * 2.7 * power;
      rotate = Math.sin(frame * 0.19) * 0.22 * power;
      break;
    case 'whip_left':
    case 'whip_right': {
      const direction = camera.move === 'whip_left' ? 1 : -1;
      const entry = clamp01(frame / Math.max(5, durationInFrames * 0.16));
      x = direction * interpolate(entry, [0, 1], [170 * power, 0], {easing: Easing.out(Easing.cubic)});
      scale = 1 + (1 - entry) * 0.08 * power;
      blur = (1 - entry) * 8 * power;
      break;
    }
    case 'crash_zoom': {
      const entry = clamp01(frame / Math.max(6, durationInFrames * 0.22));
      scale = interpolate(entry, [0, 1], [0.88, 1 + 0.12 * power], {easing: Easing.out(Easing.back(1.4))});
      blur = (1 - entry) * 2.4 * power;
      break;
    }
    default:
      break;
  }

  return {
    transform: `translate3d(${x.toFixed(3)}px, ${y.toFixed(3)}px, 0) scale(${scale.toFixed(5)}) rotate(${rotate.toFixed(4)}deg)`,
    transformOrigin: `${clamp01(camera.anchorX ?? 0.5) * 100}% ${clamp01(camera.anchorY ?? 0.5) * 100}%`,
    filter: blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : undefined,
  };
};

export const transitionStyleAtFrame = ({
  frame,
  durationInFrames,
  transition,
}: {
  frame: number;
  durationInFrames: number;
  transition: SceneTransition;
}) => {
  if (transition === 'cut') return {opacity: 1, transform: 'none', filter: undefined};
  const edge = Math.min(12, Math.max(5, Math.floor(durationInFrames * 0.12)));
  const intro = interpolate(frame, [0, edge], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const outro = interpolate(frame, [Math.max(edge, durationInFrames - edge), durationInFrames], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const visibility = Math.min(intro, outro);
  const shift = (1 - intro) * 90;
  if (transition === 'slide_left') return {opacity: visibility, transform: `translateX(${shift}px)`, filter: undefined};
  if (transition === 'slide_right') return {opacity: visibility, transform: `translateX(${-shift}px)`, filter: undefined};
  if (transition === 'zoom') return {opacity: visibility, transform: `scale(${0.92 + intro * 0.08})`, filter: undefined};
  if (transition === 'whip') return {opacity: visibility, transform: `translateX(${shift * 1.8}px)`, filter: `blur(${(1 - intro) * 6}px)`};
  return {opacity: visibility, transform: 'none', filter: undefined};
};
