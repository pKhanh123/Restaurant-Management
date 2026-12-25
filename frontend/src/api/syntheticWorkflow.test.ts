import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./config', () => ({ getApiBaseUrl: () => 'https://fixture.test' }));
import { fetchSyntheticWorkflow, parseSyntheticWorkflow } from './syntheticWorkflow';
import { teachingWorkflowFixture } from './syntheticWorkflow.fixture';

afterEach(() => vi.unstubAllGlobals());

describe('synthetic workflow client', () => {
  it('does one authorized cancellable GET for the distinct exercise endpoint', async () => {
    const data = teachingWorkflowFixture();
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data }) });
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    expect(await fetchSyntheticWorkflow('example', signal)).toEqual(data);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('https://fixture.test/api/forecasting/synthetic-workflow', {
      method: 'GET', headers: { Authorization: 'Bearer example' }, signal
    });
  });
  it('rejects operational data, permission to mutate, or an actual on a future row', () => {
    const fixture = teachingWorkflowFixture();
    expect(() => parseSyntheticWorkflow({ data: { ...fixture, source: 'verified-operational' } })).toThrow();
    expect(() => parseSyntheticWorkflow({ data: { ...fixture, procurement: { ...fixture.procurement, managerCanWrite: true } } })).toThrow();
    fixture.replay.rows[0].actual = 0;
    expect(() => parseSyntheticWorkflow({ data: fixture })).toThrow();
  });
  it('does not fall through to operational procurement when denied', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false, status: 403 });
    vi.stubGlobal('fetch', fetch);
    await expect(fetchSyntheticWorkflow('example')).rejects.toThrow('chỉ dành cho quản trị viên');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
