import { THREE } from '/three.mjs';
import { idleRightHand } from './limbs.js';
const { MathUtils, Vector3 } = THREE;
import { ART_HEIGHT, beats, GEM_RADIUS, gemPose, KIM_PLANE, KIM_POSITION, POD_POSITION, smooth } from './timing.js';

const origin = new Vector3(...KIM_POSITION);
const right = new Vector3();
const normal = new Vector3();
const direction = new Vector3();
const intersection = new Vector3();
const fromEye = new Vector3();

export function gemContact(time) {
  const gem = gemPose(time);
  return new Vector3(
    POD_POSITION[0] - GEM_RADIUS * 0.79 * Math.cos(gem.yaw),
    POD_POSITION[1] + gem.height,
    POD_POSITION[2] + GEM_RADIUS * 0.79 * Math.sin(gem.yaw)
  );
}

export function pressPose(time, eye, yaw, bob) {
  const approach = smooth((time - beats.reach) / (beats.touch - beats.reach));
  const pullback = smooth((time - beats.release) / (beats.handDown - beats.release));
  const extension = approach * (1 - pullback);
  const hit = gemContact(time);

  right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  normal.set(Math.sin(yaw), 0, Math.cos(yaw));
  direction.copy(hit).sub(eye);
  fromEye.copy(origin).sub(eye);
  const distance = normal.dot(fromEye) / normal.dot(direction);
  intersection.copy(eye).addScaledVector(direction, distance).sub(origin);
  // Project the gemstone onto Kim's plane so the fingertip meets it throughout the move.
  const x = ((intersection.dot(right) / KIM_PLANE[0] + 0.5) * 640 + 84) / 2;
  const y = ((0.5 - intersection.y / KIM_PLANE[1]) * ART_HEIGHT - bob) / 2;
  return {
    x: MathUtils.lerp(idleRightHand.x, x + 1.0, extension),
    y: MathUtils.lerp(idleRightHand.y, y, extension) - Math.sin(extension * Math.PI) * 18,
    extension,
  };
}
