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

  it('runs the approved regional scope with a bearer secret', async () => {
    process.env.CRON_SECRET = 'cron-secret';
    const response = await GET(new Request('https://example.com/api/cron/securities-sync?region=asia', {
      headers: { authorization: 'Bearer cron-secret' },
    }));
    expect(response.status).toBe(200);
  });
});
