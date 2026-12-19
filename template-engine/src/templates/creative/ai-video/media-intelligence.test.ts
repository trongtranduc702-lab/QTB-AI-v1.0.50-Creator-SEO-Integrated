import {describe, expect, it} from 'vitest';
import {composeAiVideoScenes} from './scene-composer';
import {mediaSequenceWarnings, planMediaSequence} from './media-intelligence';

describe('media intelligence', () => {
  it('chooses UI media for app demo narration and preserves readability', () => {
    const scenes = composeAiVideoScenes(['Hook mạnh.', 'Mở ứng dụng trên điện thoại và chọn giao diện.']);
    const plan = planMediaSequence(scenes, [
      {id: 'phone', kind: 'phone', path: 'phone.png', tags: ['ứng dụng', 'giao diện'], hasText: true},
      {id: 'sky', kind: 'image', path: 'sky.jpg', tags: ['bầu trời']},
    ]);
    expect(plan[1].candidate?.id).toBe('phone');
    expect(plan[1].objectFit).toBe('contain');
  });
  it('penalizes repeated media across a sequence', () => {
    const scenes = composeAiVideoScenes(['Hook.', 'Video nguồn quan trọng.', 'Video nguồn tiếp theo.']);
    const plan = planMediaSequence(scenes, [
      {id: 'a', kind: 'video', path: 'a.mp4', tags: ['video', 'nguồn']},
      {id: 'b', kind: 'video', path: 'b.mp4', tags: ['video', 'nguồn']},
    ], {maxReuse: 1});
    expect(new Set(plan.filter((x) => x.candidate).map((x) => x.candidate?.id)).size).toBeGreaterThanOrEqual(2);
    expect(mediaSequenceWarnings(plan)).toBeInstanceOf(Array);
  });
});
