import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/securities/sync/service', () => ({
  syncSecurityScopes: vi.fn(async () => [{ scope: 'a_stock', status: 'success' }]),
}));

const db = vi.hoisted(() => ({ limit: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminSupabase: () => {
    const query = { from: () => query, select: () => query, eq: () => query,
      gte: () => query, lte: () => query, limit: db.limit };
    return query;
  },
}));

vi.mock('@/lib/ontology/drift', () => ({ recordEntityMasterDrift: vi.fn(async () => null) }));

import { recordEntityMasterDrift } from '@/lib/ontology/drift';
import { syncSecurityScopes } from '@/lib/securities/sync/service';
import { GET } from './route';

describe('securities sync cron', () => {
  const original = process.env.CRON_SECRET;
  afterEach(() => {
    vi.unstubAllEnvs();
    if (original === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = original;
  });

  it('fails closed when CRON_SECRET is absent', async () => {
    delete process.env.CRON_SECRET;
    const response = await GET(new Request('https://example.com/api/cron/securities-sync?region=asia'));
    expect(response.status).toBe(503);
  });

  it('rejects missing authorization and invalid regions', async () => {
    process.env.CRON_SECRET = 'cron-secret';
    expect((await GET(new Request('https://example.com/api/cron/securities-sync?region=asia'))).status).toBe(401);
    expect((await GET(new Request('https://example.com/api/cron/securities-sync?region=other', {
      headers: { authorization: 'Bearer cron-secret' },
    }))).status).toBe(400);
  });

  it('retries quarterly revenue until a successful run and refreshes the directory daily', async () => {
    vi.stubEnv('SEC_US_UNIVERSE_ENABLED', '1');
    process.env.CRON_SECRET = 'synthetic';
    const request = new Request('https://example.invalid/api/cron/securities-sync?region=us', {
      headers: { authorization: 'Bearer synthetic' },
    });
    db.limit.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: [{ id: 'fixture' }] });
    await GET(request);
    expect(syncSecurityScopes).toHaveBeenLastCalledWith(expect.objectContaining({
      scopes: ['us_sec_listed', 'us_sec_revenue_top500'],
    }));
    await GET(request);
    expect(syncSecurityScopes).toHaveBeenLastCalledWith(expect.objectContaining({ scopes: ['us_sec_listed'] }));
  });

  it('keeps a failed sync visible when reconciliation is clean', async () => {
    process.env.CRON_SECRET = 'cron-secret';
    vi.mocked(syncSecurityScopes).mockResolvedValueOnce([{ scope: 'sp500', status: 'failed', dry_run: false }]);
    vi.mocked(recordEntityMasterDrift).mockResolvedValueOnce({ total: 0, byCategory: {} });
    const response = await GET(new Request('https://example.com/api/cron/securities-sync?region=us', {
      headers: { authorization: 'Bearer cron-secret' },
    }));
    expect(await response.json()).toMatchObject({ ok: false, drift_ok: true });
  });

  it.each([
    [{ total: 0, byCategory: {} }, true],
    [{ total: 2, byCategory: { unknown_exchange: 2 } }, true],
    [{ total: 3, byCategory: { unknown_exchange: 2, identifier_mismatch: 1 } }, false],
    [null, null],
  ] as const)('keeps sync success independent of drift %j', async (drift, drift_ok) => {
    vi.mocked(recordEntityMasterDrift).mockResolvedValueOnce(drift);
    process.env.CRON_SECRET = 'cron-secret';
    const response = await GET(new Request('https://example.com/api/cron/securities-sync?region=asia', {
      headers: { authorization: 'Bearer cron-secret' },
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, drift, drift_ok });
  });
});
