import { revalidateTag } from 'next/cache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

vi.mock('next/cache', () => ({ revalidateTag: vi.fn() }));

const secret = 'test-purge-secret';

function purge(tag: string, header?: string) {
  return POST(new Request(`https://alpha.example/api/cache/revalidate?tag=${tag}`, {
    method: 'POST',
    headers: header === undefined ? {} : { 'x-purge-secret': header },
  }));
}

describe('POST /api/cache/revalidate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CACHE_PURGE_SECRET', secret);
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([undefined, ''])('stays closed with secret %j', async (value) => {
    vi.stubEnv('CACHE_PURGE_SECRET', value);
    const response = await purge('all', secret);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'purge_unavailable' });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([undefined, 'wrong'])('refuses header %j', async (header) => {
    const response = await purge('all', header);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'unauthorized' });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('revalidates a known tag', async () => {
    const response = await purge('tushare-daily', secret);
    expect(response.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledExactlyOnceWith('tushare-daily');
  });

  it('rejects an unknown tag', async () => {
    expect((await purge('unknown', secret)).status).toBe(400);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('revalidates every known tag for all', async () => {
    const response = await purge('all', secret);
    expect(response.status).toBe(200);
    expect(vi.mocked(revalidateTag).mock.calls).toEqual([
      ['tushare'],
      ['tushare-daily'],
      ['tushare-daily-basic'],
      ['tushare-fina-indicator'],
      ['tushare-income'],
      ['tushare-balance'],
      ['tushare-cashflow'],
      ['tushare-holders'],
    ]);
  });
});
