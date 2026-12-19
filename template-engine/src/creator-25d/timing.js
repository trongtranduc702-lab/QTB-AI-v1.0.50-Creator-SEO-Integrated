export const FPS = 30;
export const WIDTH = 540;
export const HEIGHT = 960;
export const DURATION = 11;
export const FIELD_OF_VIEW = 46;
export const KIM_POSITION = [-0.53, 1.32, 0.32];
export const KIM_PLANE = [1.98, 2.68];
export const PORTAL_X = -2.58;
export const POD_POSITION = [0.74, 0, -0.30];
export const GEM_RADIUS = 0.208;
export const ART_WIDTH = 1120;
export const ART_HEIGHT = 864;

export const beats = {
  glance: 1.12,
  reach: 1.66,
  touch: 2.80,
  release: 3.19,
  handDown: 4.12,
  flare: 3.13,
  portalOpen: 3.34,
  followShot: 3.30,
  pull: 3.55,
  space: 5.48,
};

const cameraKeys = [
  { time: 0, eye: [-2.42, 1.64, 6.10], aim: [-0.15, 1.27, 0.05] },
  { time: 1.65, eye: [-2.33, 1.62, 6.08], aim: [-0.15, 1.28, 0.08] },
  { time: 2.80, eye: [-2.13, 1.60, 6.02], aim: [-0.10, 1.29, 0.10] },
  { time: 3.33, eye: [-1.51, 1.57, 5.89], aim: [-0.10, 1.30, 0.10] },
  { time: 4.25, eye: [0.00, 1.60, 5.65], aim: [-0.19, 1.32, 0.14] },
  { time: 5.27, eye: [1.15, 1.68, 5.21], aim: [-0.35, 1.34, 0.15] },
  { time: 6.40, eye: [1.55, 1.71, 4.98], aim: [-0.48, 1.36, 0.18] },
  { time: 8, eye: [1.68, 1.71, 4.90], aim: [-0.48, 1.38, 0.19] },
];

const portalCameraKeys = [
  {time:0, eye:[-2.42,1.66,6.25], aim:[-0.15,1.27,0.05]},
  {time:0.9, eye:[-1.89,1.66,5.98], aim:[-0.18,1.38,0.05]},
  {time:beats.reach, eye:[-1.23,1.71,5.68], aim:[-0.23,1.49,0.04]},
  {time:beats.touch, eye:[-0.68,1.65,5.33], aim:[-0.24,1.52,0.04]},
  {time:beats.followShot, eye:[-0.51,1.61,5.19], aim:[-0.25,1.54,0.04]},
  {time:4.0, eye:[-0.18,1.62,4.76], aim:[-0.15,1.62,0.01]},
  {time:4.7, eye:[0.04,1.65,3.55], aim:[0.23,1.66,-0.14]},
  {time:beats.space, eye:[0.10,1.68,2.58], aim:[0.52,1.56,-0.33]},
];

export function smooth(value) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function gemPose(time) {
  const press = smooth((time - beats.touch) / 0.11) *
    (1 - smooth((time - beats.release) / 0.9));
  const idle = 1 - smooth((time - beats.reach) / 0.66);
  return {
    height: 1.48 + Math.sin(time * 2.4) * 0.025 * idle - 0.067 * press,
    yaw: -0.07 + 0.34 * (time - beats.release) * smooth((time - beats.release) / 0.7),
  };
}

export function characterYaw(eye) {
  const yaw = Math.atan2(eye[0] - KIM_POSITION[0], eye[2] - KIM_POSITION[2]) * 0.72;
  return Math.max(-0.52, Math.min(0.52, yaw));
}

function slope(keys, index, property, axis) {
  if (index === 0 || index === keys.length - 1) return 0;
  const left = keys[index - 1];
  const middle = keys[index];
  const right = keys[index + 1];
  const a = (middle[property][axis] - left[property][axis]) / (middle.time - left.time);
  const b = (right[property][axis] - middle[property][axis]) / (right.time - middle.time);
  return a * b > 0 ? (2 * a * b) / (a + b) : 0;
}

export function cameraPose(seconds, action) {
  const keys = action === 'portal' ? portalCameraKeys : cameraKeys;
  const time = Math.min(keys.at(-1).time, Math.max(0, seconds));
  const next = keys.findIndex((key, index) => index > 0 && time <= key.time);
  const left = keys[next - 1];
  const right = keys[next];
  const duration = right.time - left.time;
  const t = (time - left.time) / duration;
  const t2 = t * t;
  const t3 = t2 * t;

  function sample(property) {
    return left[property].map((value, axis) =>
      (2 * t3 - 3 * t2 + 1) * value
      + (t3 - 2 * t2 + t) * duration * slope(keys, next - 1, property, axis)
      + (3 * t2 - 2 * t3) * right[property][axis]
      + (t3 - t2) * duration * slope(keys, next, property, axis)
    );
  }

  return { eye: sample('eye'), aim: sample('aim') };
}
