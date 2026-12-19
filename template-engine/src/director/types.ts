export const CAMERA_MOVES = [
  'static',
  'push_in',
  'pull_out',
  'pan_left',
  'pan_right',
  'tilt_up',
  'tilt_down',
  'tracking',
  'parallax',
  'handheld',
  'whip_left',
  'whip_right',
  'crash_zoom',
] as const;

export const MOTION_MODES = ['clean', 'dynamic', 'cinematic', 'viral'] as const;
export const SCENE_ROLES = ['hook', 'body', 'ending'] as const;
export const SCENE_TRANSITIONS = ['cut', 'fade', 'slide_left', 'slide_right', 'zoom', 'whip'] as const;

export type CameraMove = (typeof CAMERA_MOVES)[number];
export type MotionMode = (typeof MOTION_MODES)[number];
export type SceneRole = (typeof SCENE_ROLES)[number];
export type SceneTransition = (typeof SCENE_TRANSITIONS)[number];

export type CameraDirection = {
  move: CameraMove;
  intensity?: number;
  anchorX?: number;
  anchorY?: number;
};
