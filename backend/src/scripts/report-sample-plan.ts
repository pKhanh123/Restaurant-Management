import { currentBusinessDate, isValidBusinessDate } from '../modules/reports/end-of-day/end-of-day.time';

export const REPORT_SAMPLE_PREFIX = 'SYN-RPT';
export const reportSampleKey = (kind: string, index: string | number) => `${REPORT_SAMPLE_PREFIX}-${kind}-${index}`;
export function shiftSampleDate(date: string, days: number) {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}
export function sampleTime(date: string, minute: number) {
  return new Date(new Date(`${date}T00:00:00+07:00`).getTime() + minute * 60_000);
}
export interface ReportSampleOptions { days: number; endDate: string; seed: number }
export function reportSampleOptions(input: Partial<ReportSampleOptions>, now = new Date()): ReportSampleOptions {
  const days = input.days ?? 90, endDate = input.endDate ?? shiftSampleDate(currentBusinessDate(now), -1), seed = input.seed ?? 20261230;
  if (!Number.isInteger(days) || days < 3 || days > 180) throw new Error('Report samples require 3–180 days.');
  if (!isValidBusinessDate(endDate) || endDate >= currentBusinessDate(now)) throw new Error('Report samples must end before today in Vietnam.');
  if (!Number.isSafeInteger(seed) || seed < 1 || seed > 0xFFFFFFFF) throw new Error('Report random seed must be a positive uint32.');
  return { days, endDate, seed };
}
export function reportSamplePlan(options: ReportSampleOptions) {
  let state = options.seed >>> 0;
  const random = (max: number) => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return Math.floor(state / 0x100000000 * max); };
  let sequence = 0;
  return Array.from({ length: options.days }, (_, dayIndex) => {
    const date = shiftSampleDate(options.endDate, dayIndex - options.days + 1);
    const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    const count = (weekend ? 10 : 6) + random(7);
    const orders = Array.from({ length: count }, () => {
      const id = ++sequence, roll = random(100), crossing = id % 41 === 0;
      const kind = roll < 5 ? 'VOID' : roll < 8 ? 'PAID_CANCEL' : roll < 18 ? 'RETURN' : 'SALE';
      const method = crossing ? 'BANK_TRANSFER' as const : (['CASH', 'CASH', 'CASH', 'BANK_TRANSFER', 'BANK_TRANSFER', 'E_WALLET'] as const)[random(6)];
      const booking = id % 9 === 0 && kind === 'SALE' && !crossing;
      const orderType = booking ? 'DINE_IN' as const : (['DINE_IN', 'DINE_IN', 'TAKE_AWAY', 'DELIVERY'] as const)[random(4)];
      const firstMenu = random(12), size = 1 + random(3);
      return { id, kind, method, booking, orderType, payLater: id % 4 === 0 && !booking && kind === 'SALE',
        minute: crossing ? 23 * 60 + 45 : 9 * 60 + random(12 * 60), prepMinutes: 4 + random(16),
        returnDelay: kind === 'RETURN' && dayIndex < options.days - 3 ? 1 + random(2) : 0,
        restock: id % 2 === 0, customer: random(20),
        items: Array.from({ length: size }, (_, line) => ({ menu: (firstMenu + line * 3) % 12, quantity: 1 + random(3) })) };
    }).sort((a, b) => a.minute - b.minute || a.id - b.id);
    return { date, orders };
  });
}
