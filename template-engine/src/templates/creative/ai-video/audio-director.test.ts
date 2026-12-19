import {describe, expect, it} from 'vitest';
import {composeAiVideoScenes} from './scene-composer';
import {planAiVideoAudio} from './audio-director';

describe('audio director', () => {
  it('plans voice-first music and SFX cues', () => {
    const scenes = composeAiVideoScenes(['Bạn đang làm sai điều này.', 'Kết quả tăng 42%.']);
    const plan = planAiVideoAudio(scenes, 'viral');
    expect(plan).toHaveLength(2);
    expect(plan[0].targetMusicDb).toBeLessThan(0);
  });
});
