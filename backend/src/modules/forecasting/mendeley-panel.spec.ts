import { describe, expect, it } from 'vitest';
import { parseMendeleyDemandCsv } from './mendeley-panel';

const header = ';DEMAND_DATE;CALAMARI;FISCH;GARNELEN;HAEHNCHEN;KOEFTE;LAMM;STEAK';
const row = (date: string, quantity: string) => `1;${date};${quantity};2;3;4;5;6;7`;

describe('Mendeley external daily demand panel', () => {
  it('maps month.day.year to a complete seven-dish panel without extra CSV features', () => {
    const csv = [header, row('1.1.2015', '0'), row('1.2.2015', '8')].join('\n');
    const panel = parseMendeleyDemandCsv(csv, '2015-01-01', '2015-01-02');
    expect(panel).toHaveLength(14);
    expect(panel[0]).toEqual({ date: '2015-01-01', menuItemId: 1, quantity: 0 });
    expect(panel.at(-1)).toEqual({ date: '2015-01-02', menuItemId: 7, quantity: 7 });
  });

  it('rejects missing calendar days, duplicates and invalid target quantities', () => {
    expect(() => parseMendeleyDemandCsv([header, row('1.1.2015', '1'), row('1.3.2015', '2')].join('\n'), '2015-01-01', '2015-01-03')).toThrow('missing calendar date');
    expect(() => parseMendeleyDemandCsv([header, row('1.1.2015', '1'), row('1.1.2015', '2')].join('\n'), '2015-01-01', '2015-01-01')).toThrow('Duplicate Mendeley date');
    expect(() => parseMendeleyDemandCsv([header, row('1.1.2015', '-1')].join('\n'), '2015-01-01', '2015-01-01')).toThrow('Invalid CALAMARI demand');
  });
});
