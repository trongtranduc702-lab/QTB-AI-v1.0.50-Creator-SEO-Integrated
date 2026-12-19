import {describe, expect, it} from 'vitest';
import {buildAiVideoProductionPlan} from './production-plan';
import {buildProductionControlModel} from './production-control';

describe('production control', () => {
  it('maps production plan to creator rows', () => {
    const plan = buildAiVideoProductionPlan(['Bạn chỉ có 3 giây để giữ người xem.', 'Doanh thu tăng 42% trong quý này.']);
    const model = buildProductionControlModel(plan, 'draft');
    expect(model.rows).toHaveLength(2);
    expect(model.previewMode).toBe('draft');
    expect(model.rows[0].sceneIndex).toBe(0);
  });
});
