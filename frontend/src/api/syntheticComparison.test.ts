import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./config', () => ({ getApiBaseUrl: () => 'https://forecast.test' }));
import { fetchSyntheticComparison } from './forecasting';

function fixture() {
  return { version: 'syn-shadow-v1', source: 'synthetic', readOnly: true, historyThrough: '2026-11-30',
    defaultModel: 'four_week_mean', model: 'random_forest_global_v1',
    days: Array.from({ length: 7 }, (_, i) => '2026-12-0' + (i + 1)),
    dishes: Array.from({ length: 7 }, (_, i) => ({ sku: 'SYN-MENU-' + (i + 1), name: 'Gà ' + (i + 1),
      baseline: Array(7).fill(0), randomForest: Array(7).fill(1) })),
    holdout: { sampleCount: 392, weekCount: 8, rfWinWeeks: 6, baselineWape: .4, randomForestWape: .39,
      relativeGain: .025, requiredGain: .05 } };
}
function stub(data: ReturnType<typeof fixture>) {
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: () => ({ data }) });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
describe('synthetic comparison API', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('keeps valid true zero and uses the authenticated read-only endpoint', async () => {
    const fetch = stub(fixture());
    const scope = new AbortController();
    expect((await fetchSyntheticComparison('t', scope.signal)).dishes[0].baseline[0]).toBe(0);
    expect(fetch).toHaveBeenCalledWith('https://forecast.test/api/forecasting/synthetic-comparison', {
      headers: { Authorization: 'Bearer t' }, signal: scope.signal
    });
  });
  it.each(['null-portion', 'missing-metric', 'duplicate-day', 'duplicate-dish', 'stale-period'])('rejects %s', async issue => {
    const d = fixture();
    if (issue === 'null-portion') d.dishes[0].baseline[1] = null;
    if (issue === 'missing-metric') Object.assign(d.holdout, { baselineWape: null });
    if (issue === 'duplicate-day') d.days[1] = d.days[0];
    if (issue === 'duplicate-dish') d.dishes[1].sku = d.dishes[0].sku;
    if (issue === 'stale-period') d.historyThrough = '2026-12-07';
    stub(d);
    await expect(fetchSyntheticComparison('t')).rejects.toThrow('không hợp lệ');
  });
});
