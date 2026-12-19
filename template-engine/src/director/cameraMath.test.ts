import {describe, expect, it} from 'vitest';
import {cameraStyleAtFrame, transitionStyleAtFrame} from './cameraMath';

describe('Camera Director', () => {
  it('pushes in deterministically', () => {
    const start = cameraStyleAtFrame({frame: 0, durationInFrames: 90, camera: {move: 'push_in', intensity: 1}, motionMode: 'dynamic'});
    const end = cameraStyleAtFrame({frame: 89, durationInFrames: 90, camera: {move: 'push_in', intensity: 1}, motionMode: 'dynamic'});
    expect(start.transform).toContain('scale(1.00000)');
    expect(end.transform).toContain('scale(1.12000)');
  });

  it('keeps static shots stable', () => {
    const style = cameraStyleAtFrame({frame: 42, durationInFrames: 90, camera: {move: 'static'}, motionMode: 'clean'});
    expect(style.transform).toContain('translate3d(0.000px, 0.000px, 0) scale(1.00000)');
  });

  it('fades scene edges but not the middle', () => {
    const start = transitionStyleAtFrame({frame: 0, durationInFrames: 90, transition: 'fade'});
    const middle = transitionStyleAtFrame({frame: 45, durationInFrames: 90, transition: 'fade'});
    expect(start.opacity).toBe(0);
    expect(middle.opacity).toBe(1);
  });
});
