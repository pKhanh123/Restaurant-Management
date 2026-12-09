/** The external Mendeley dataset is for method evaluation, never restaurant inventory. */
import { preparePanel, type DailyDemand } from './backtest';

export const MENDELEY_DATASET = {
  doi: '10.17632/xv5kp6mxv7.1',
  license: 'CC BY 4.0',
  sha256: 'eb7d66f029043e000016015666410ab0b6921d268b20c290a01b1c8949673e8b',
  startDate: '2015-01-01',
  endDate: '2015-11-07',
  dishes: ['CALAMARI', 'FISCH', 'GARNELEN', 'HAEHNCHEN', 'KOEFTE', 'LAMM', 'STEAK'],
} as const;

const parseDatasetDate = (value: string): string => {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  if (!match) throw new Error(`Invalid Mendeley DEMAND_DATE: ${value}`);
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) {
    throw new Error(`Invalid Mendeley DEMAND_DATE: ${value}`);
  }
  return date.toISOString().slice(0, 10);
};

export function parseMendeleyDemandCsv(
  csv: string,
  startDate: string = MENDELEY_DATASET.startDate,
  endDate: string = MENDELEY_DATASET.endDate,
): DailyDemand[] {
  const lines = csv.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  if (lines.length < 2) throw new Error('Mendeley CSV has no data rows');
  const header = lines[0].split(';');
  const columns = ['DEMAND_DATE', ...MENDELEY_DATASET.dishes].map(name => {
    const index = header.indexOf(name);
    if (index < 0 || header.lastIndexOf(name) !== index) throw new Error(`Missing or duplicate Mendeley column: ${name}`);
    return index;
  });
  const seenDates = new Set<string>();
  const panel: DailyDemand[] = [];
  for (const [index, line] of lines.slice(1).entries()) {
    const cells = line.split(';');
    if (cells.length !== header.length) throw new Error(`Mendeley row ${index + 2} has ${cells.length} columns, expected ${header.length}`);
    const date = parseDatasetDate(cells[columns[0]]);
    if (seenDates.has(date)) throw new Error(`Duplicate Mendeley date: ${date}`);
    seenDates.add(date);
    for (let dish = 0; dish < MENDELEY_DATASET.dishes.length; dish++) {
      const raw = cells[columns[dish + 1]];
      const quantity = Number(raw);
      if (raw.trim() === '' || !Number.isSafeInteger(quantity) || quantity < 0) {
        throw new Error(`Invalid ${MENDELEY_DATASET.dishes[dish]} demand on ${date}`);
      }
      if (date >= startDate && date <= endDate) panel.push({ date, menuItemId: dish + 1, quantity });
    }
  }
  if (!panel.length) throw new Error('Selected Mendeley window is empty');
  const prepared = preparePanel(panel);
  if (prepared.dates[0] !== startDate || prepared.dates.at(-1) !== endDate) {
    throw new Error('Selected Mendeley window does not cover both requested endpoints');
  }
  return panel.sort((a, b) => a.date.localeCompare(b.date) || a.menuItemId - b.menuItemId);
}
