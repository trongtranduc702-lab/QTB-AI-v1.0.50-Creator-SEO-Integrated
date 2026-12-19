import {describe, expect, it} from 'vitest';
import {getTemplateContract, normalizeTemplateData} from './templateContract';
import {TEMPLATE_REGISTRY} from './registry';

describe('template contract', () => {
  it('exposes the canonical media showcase output dimensions', () => {
    const contract = getTemplateContract('news/media-showcase');
    expect(contract).toMatchObject({version: 2, width: 1080, height: 1920, layoutMode: 'persistent'});
  });

  it('keeps only editable fields and applies safe defaults', () => {
    const normalized = normalizeTemplateData('news/media-showcase', {
      headline: '  Tiêu đề   người dùng  ',
      publicationDate: '',
      publisher: 'Nguồn thử nghiệm',
      color: 'hotpink',
    });
    expect(normalized).toEqual({
      headline: 'Tiêu đề người dùng',
      publicationDate: '30.08.2026',
      publisher: 'Nguồn thử nghiệm',
    });
  });

  it('exposes an editable locked contract for every registered template', () => {
    expect(TEMPLATE_REGISTRY.length).toBeGreaterThanOrEqual(33);
    expect(new Set(TEMPLATE_REGISTRY.map((template) => template.id)).size).toBe(TEMPLATE_REGISTRY.length);
    for (const template of TEMPLATE_REGISTRY) {
      expect(getTemplateContract(template.id)).toMatchObject({
        id: template.id,
        version: 2,
        width: 1080,
        height: 1920,
      });
    }
  });

  it('normalizes editable content for a generated template contract', () => {
    expect(normalizeTemplateData('news/tech-dark', {
      headline: '  Tiêu đề   công nghệ  ',
      body: 'Nội dung người dùng',
      color: 'hotpink',
    })).toEqual({
      headline: 'Tiêu đề công nghệ',
      body: 'Nội dung người dùng',
    });
  });
});
