import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerSupabase } from '@/lib/supabase/server';

vi.mock('@/lib/supabase/server', () => ({
  serverIsSupabaseConfigured: vi.fn(() => true),
  getServerSupabase: vi.fn(async () => ({ from: vi.fn() })),
}));

import { POST } from './route';

describe('POST /api/securities/validate', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.restoreAllMocks());

  it.each(['anon', 'signed_in', 'admin'])('validates locally for %s', async level => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected fetch'));
    const row = { ticker: '600519.SH', is_active: true, list_status: 'listed', source: 'tushare_stock_basic' };
    const from = vi.fn((table: string) => ({
      select: () => table === 'stocks_universe'
        ? { in: async () => ({ data: [row] }) }
        : { eq: () => ({ maybeSingle: async () => ({ data: { role: level } }) }) },
    }));
    const user = level === 'anon' ? null : { id: 'viewer' };
    vi.mocked(getServerSupabase).mockResolvedValueOnce({
      auth: { getUser: async () => ({ data: { user } }) },
      from,
    } as unknown as Awaited<ReturnType<typeof getServerSupabase>>);
    const response = await POST(new Request('https://example.com/api/securities/validate', {
      method: 'POST',
      body: JSON.stringify({ tickers: ['600519', 'NOT-A-TICKER'] }),
    }));

    expect(fetcher).not.toHaveBeenCalled();
    expect(from).toHaveBeenCalledWith('stocks_universe');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ accepted: ['600519.SH'], rejected: ['NOT-A-TICKER'] });
  });

  it('rejects malformed input before querying the security master', async () => {
    const response = await POST(new Request('https://example.com/api/securities/validate', {
      method: 'POST',
      body: JSON.stringify({ tickers: [] }),
    }));

    expect(response.status).toBe(400);
    expect(getServerSupabase).not.toHaveBeenCalled();
  });
});
