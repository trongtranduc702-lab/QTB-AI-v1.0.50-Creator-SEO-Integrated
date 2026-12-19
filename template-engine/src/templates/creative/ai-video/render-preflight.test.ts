import {describe, expect, it} from 'vitest';
import {composeAiVideoScenes} from './scene-composer';
import {planMediaSequence} from './media-intelligence';
import {getAiVideoRenderProfile} from './render-profile';
import {preflightAiVideoRender} from './render-preflight';

describe('AI video render preflight', () => {
  it('returns a deterministic cache key and valid report', () => {
    const scenes = composeAiVideoScenes(['Hook AI video.', 'Mở ứng dụng và xem giao diện.']);
    const media = planMediaSequence(scenes, [{id: 'ui', kind: 'browser', path: 'ui.png', tags: ['ứng dụng', 'giao diện'], width: 1080, height: 1920, hasText: true}]);
    const profile = getAiVideoRenderProfile('preview-balanced');
    const a = preflightAiVideoRender(profile, scenes, media);
    const b = preflightAiVideoRender(profile, scenes, media);
    expect(a.ok).toBe(true);
    expect(a.cacheKey).toBe(b.cacheKey);
  });
  it('blocks empty videos', () => {
    const report = preflightAiVideoRender(getAiVideoRenderProfile(), []);
    expect(report.ok).toBe(false);
    expect(report.issues.some((issue) => issue.code === 'NO_SCENES')).toBe(true);
  });
});
