import {describe, expect, it} from 'vitest';
import {composeAiVideoScenes} from './scene-composer';
import {auditStoryboard, autoImproveStoryboard} from './storyboard-qa';

describe('storyboard QA', () => {
  it('scores a composed storyboard and can improve weak opening scenes', () => {
    const scenes = composeAiVideoScenes(['Đây là điều thay đổi mọi thứ.', 'Doanh thu tăng 42% chỉ sau ba tháng.']);
    const report = auditStoryboard(scenes);
    expect(report.sceneScores).toHaveLength(2);
    expect(report.score).toBeGreaterThan(0);
    expect(autoImproveStoryboard(scenes, report)).toHaveLength(2);
  });
});
