import { describe, expect, it } from 'vitest';
import { serializeInventoryWasteCsv } from '../../src/modules/inventory/inventory-waste.export';

describe('inventory waste export', () => {
  it('giữ nguyên nhân môi trường trong file đối chiếu', () => {
    const csv = serializeInventoryWasteCsv([{
      wasteCode: 'XH000001', wastedAt: new Date('2026-12-23T00:00:00.000Z'),
      creatorName: 'QA', totalValue: 1000, reasonCode: 'ENVIRONMENT', note: 'Mất nước', status: 'COMPLETED'
    }]).toString('utf8');
    expect(csv).toContain('Nguyên nhân');
    expect(csv).toContain('XH000001,2026-12-23T00:00:00.000Z,QA,1000,ENVIRONMENT,Mất nước,COMPLETED');
  });
});
