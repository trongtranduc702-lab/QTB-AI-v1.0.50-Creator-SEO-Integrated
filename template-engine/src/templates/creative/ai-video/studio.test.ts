import {describe, expect, it} from 'vitest';
import {createStudioConfig, duplicateStudioConfig, exportStudioConfig, importStudioConfig} from './studio';

describe('AI video template studio', () => {
  it('creates a preset-backed editable template', () => {
    const config = createStudioConfig('viral');
    expect(config.typography.captionVariant).toBe('viral');
    expect(config.scenes.enabled).toContain('hook');
  });
  it('round-trips exported config and clamps unsafe values', () => {
    const config = createStudioConfig('tech', {typography: {headlineWeight: 2000, headlineScale: 9, captionVariant: 'classic', captionMaxWords: 50}} as never);
    const roundTrip = importStudioConfig(exportStudioConfig(config));
    expect(roundTrip.typography.headlineWeight).toBe(950);
    expect(roundTrip.typography.captionMaxWords).toBe(10);
  });
  it('duplicates without mutating the source', () => {
    const config = createStudioConfig('cinematic');
    const copy = duplicateStudioConfig(config);
    expect(copy.id).not.toBe(config.id);
    expect(config.name).toBe('Cinematic Custom');
  });
});
