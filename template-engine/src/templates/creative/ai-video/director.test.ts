import {describe, expect, it} from 'vitest';
import {detectSceneArchetype, directAiVideoScene} from './director';

describe('AI video scene director', () => {
  it('always treats the first scene as a hook', () => {
    expect(detectSceneArchetype('Bất kỳ nội dung nào', 0)).toBe('hook');
  });
  it('detects data scenes', () => {
    expect(detectSceneArchetype('Doanh thu tăng 42% trong năm nay', 2)).toBe('data');
  });
  it('detects process scenes', () => {
    expect(detectSceneArchetype('Bước tiếp theo là tạo giọng nói', 3)).toBe('process');
  });
  it('assigns narrative camera intent', () => {
    expect(directAiVideoScene('Demo giao diện trên điện thoại', 2).camera).toBe('push-in');
  });
});
