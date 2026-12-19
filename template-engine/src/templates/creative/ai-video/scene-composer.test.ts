import {describe, expect, it} from 'vitest';
import {composeAiVideoScenes} from './scene-composer';
import {createStudioConfig} from './studio';

describe('AI scene composer', () => {
  it('turns narration into scene-specific composition recipes', () => {
    const scenes = composeAiVideoScenes([
      'AI có thể dựng video này trong vài giây.',
      'Doanh thu tăng 42% sau ba tháng.',
      'Mở ứng dụng và chọn giao diện cần demo.',
    ], {studio: createStudioConfig('tech')});
    expect(scenes[0].archetype).toBe('hook');
    expect(scenes[1].composition).toBe('stat-focus');
    expect(scenes[2].composition).toBe('device-frame');
  });
  it('prefers full-bleed media for source-backed hooks', () => {
    const [scene] = composeAiVideoScenes(['Đây là khoảnh khắc thay đổi mọi thứ.'], {sourceMediaByScene: [true]});
    expect(scene.composition).toBe('media-fullbleed');
  });
});
