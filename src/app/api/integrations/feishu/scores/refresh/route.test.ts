import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminSupabase: () => ({}) }));
vi.mock('@/lib/analyst/score-store', () => ({ refreshScoresFor: mocks.refresh }));
import { POST } from './route';

const owner = '11111111-2222-4333-8444-555555555555';
const analyst = '22222222-3333-4444-8555-666666666666';
const token = 'i'.repeat(40);
const post = (query: string, auth = 'Bearer ' + token) =>
  POST(new Request(`https://alpha.example/api/integrations/feishu/scores/refresh?${query}`,
    { method: 'POST', headers: { authorization: auth } }));

describe('Feishu score refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('FEISHU_SIMULATION_INGEST_ENABLED', 'true');
    vi.stubEnv('FEISHU_SIMULATION_INGEST_TOKEN', token);
    vi.stubEnv('FEISHU_SIMULATION_OWNER_ID', owner);
    vi.stubEnv('FEISHU_SIMULATION_ANALYSTS', JSON.stringify({ sampleB: analyst }));
    mocks.refresh.mockResolvedValue({ scored: 2, skipped: 1, reasons: { price_unavailable: 0, before_window: 0, too_recent: 1 }, nextTicker: '01810.HK' });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('refreshes one page of the configured owner and returns the next cursor', async () => {
    const response = await post(`owner=${owner}&afterTicker=`);
    expect(response.status).toBe(200);
    expect(mocks.refresh).toHaveBeenCalledWith({}, owner, '');
    expect(await response.json()).toEqual({ scored: 2, skipped: 1, reasons: { price_unavailable: 0, before_window: 0, too_recent: 1 }, nextTicker: '01810.HK' });
    await post(`owner=${owner}&afterTicker=01810.HK`);
    expect(mocks.refresh).toHaveBeenLastCalledWith({}, owner, '01810.HK');
  });

  it('refuses other tokens, owners and parameters', async () => {
    expect((await post(`owner=${owner}`, 'Bearer ' + 'x'.repeat(40))).status).toBe(401);
    expect((await post(`owner=${analyst}`)).status).toBe(403);
    expect((await post(`owner=${owner}&analyst=sampleB`)).status).toBe(400);
    expect((await post(`owner=${owner}&afterTicker=A&afterTicker=B`)).status).toBe(400);
    expect((await post(`owner=${owner}&afterTicker=${'A'.repeat(33)}`)).status).toBe(400);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('reports a failed refresh without its details', async () => {
    mocks.refresh.mockRejectedValue(new Error('price feed down: secret detail'));
    const response = await post(`owner=${owner}&afterTicker=`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'refresh_unavailable' });
  });

  it('is off unless ingestion is enabled', async () => {
    vi.stubEnv('FEISHU_SIMULATION_INGEST_ENABLED', 'false');
    expect((await post(`owner=${owner}&afterTicker=`)).status).toBe(404);
  });
});
