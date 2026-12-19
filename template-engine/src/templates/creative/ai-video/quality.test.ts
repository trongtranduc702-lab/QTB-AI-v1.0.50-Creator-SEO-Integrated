import {describe, expect, it} from 'vitest';
import {planAiVideoQuality, sceneVariationWarnings} from './quality-planner';
import {extractEmphasisWords} from './quality';

describe('AI video quality planner', () => {
  it('makes the opening a hook and assigns semantic media', () => {
    const plans = planAiVideoQuality([
      {narration: 'Đây là cách AI giúp bạn tạo video trong 30 giây.'},
      {narration: 'Mở ứng dụng và chọn giao diện bạn muốn demo.'},
      {narration: 'Doanh thu tăng 42% sau ba tháng.'},
    ], 'viral');
    expect(plans[0].archetype).toBe('hook');
    expect(plans[1].media.kind).toMatch(/browser|phone/);
    expect(plans[2].archetype).toBe('data');
    expect(plans[0].pacing.cutCadence).toBe('fast');
  });

  it('extracts useful emphasis tokens', () => {
    expect(extractEmphasisWords('Doanh thu tăng 42% nhờ automation mạnh hơn.')).toEqual(expect.arrayContaining(['42%']));
  });

  it('warns when scene archetypes repeat too much', () => {
    const plans = planAiVideoQuality([
      {narration: 'Một câu ngắn'},
      {narration: 'Một câu ngắn khác', archetype: 'kinetic-text'},
      {narration: 'Một câu ngắn nữa', archetype: 'kinetic-text'},
      {narration: 'Một câu ngắn tiếp theo', archetype: 'kinetic-text'},
    ], 'minimal');
    expect(sceneVariationWarnings(plans).some(w => w.includes('repeat archetype "kinetic-text"'))).toBe(true);
  });

  it('preserves process detection for narration containing next-step cues', () => {
    const plans = planAiVideoQuality([
      {narration: 'Một câu ngắn'},
      {narration: 'Một câu ngắn khác'},
      {narration: 'Một câu ngắn nữa'},
      {narration: 'Một câu ngắn tiếp theo'},
    ], 'minimal');
    expect(plans.map(p => p.archetype)).toEqual(['hook', 'kinetic-text', 'kinetic-text', 'process']);
    expect(sceneVariationWarnings(plans)).toEqual([]);
  });

  it('warns about repeated archetypes even when separated by other scenes', () => {
    const plans = planAiVideoQuality([
      {narration: 'Opening', archetype: 'hook'},
      {narration: 'A', archetype: 'kinetic-text'},
      {narration: 'Data', archetype: 'data'},
      {narration: 'B', archetype: 'kinetic-text'},
      {narration: 'Pause', archetype: 'emotional-hold'},
      {narration: 'C', archetype: 'kinetic-text'},
    ], 'minimal');
    expect(sceneVariationWarnings(plans).some(w => w.includes('"kinetic-text" appears 3 times'))).toBe(true);
  });

  it('accepts an empty or a short varied sequence', () => {
    expect(sceneVariationWarnings([])).toEqual([]);
    expect(sceneVariationWarnings(planAiVideoQuality([
      {narration: 'Opening', archetype: 'hook'},
      {narration: 'Data', archetype: 'data'},
      {narration: 'Closing', archetype: 'emotional-hold'},
    ], 'minimal'))).toEqual([]);
  });
});
