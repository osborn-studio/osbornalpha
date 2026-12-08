import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchEastmoneyKline } from './eastmoney';

describe('Eastmoney K-line adapter', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('requests A-share daily bars as qfq and preserves adjustment metadata', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('cb({"data":{"klines":["2026-08-11,10,11,12,9,100"]}});', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchEastmoneyKline('600519.SH', 'D', 22, { adjustment: 'qfq' });
    expect(String(fetchMock.mock.calls[0][0])).toContain('&fqt=1');
    expect(result).toMatchObject({ source: 'eastmoney', adjustment: 'qfq', volumeUnit: 'shares' });
    expect(result?.bars[0].volume).toBe(10_000);
  });

  it('requests A-share daily bars as hfq with Eastmoney back-adjustment', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('cb({"data":{"klines":["2026-08-11,10,11,12,9,100"]}});', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await fetchEastmoneyKline('600519.SH', 'D', 22, { adjustment: 'hfq' });
    expect(String(fetchMock.mock.calls[0][0])).toContain('&fqt=2');
    expect(result).toMatchObject({ source: 'eastmoney', adjustment: 'hfq', volumeUnit: 'shares' });
  });

  it('requests unadjusted HK history with explicit semantics', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => new Response('cb({"data":{"klines":["2026-08-11,10,11,12,9,100"]}});', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect((await fetchEastmoneyKline('00700.HK', 'D', 22, { adjustment: 'none' }))?.adjustment).toBe('none');
    expect(String(fetchMock.mock.calls[0][0])).toContain('&fqt=0');
  });

  it.each([['00700.HK', 100], ['600519.SH', 10_000]])('preserves local minute labels and share volume for %s', async (ticker, volume) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('cb({"data":{"klines":["2026-08-11 09:31,10,11,12,9,100"]}});')));
    const result = await fetchEastmoneyKline(ticker, '1', 240);
    expect(result).toMatchObject({ adjustment: 'intraday', volumeUnit: 'shares', bars: [{ time: '2026-08-11 09:31', volume }] });
  });

  it.each([
    ['1', '2026-12-09 00:01'],
    ['5', '2026-07-15 00:05:00'],
  ] as const)('passes through the raw Beijing label for US period %s', async (period, time) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(`cb({"data":{"klines":["${time},10,11,12,9,100"]}});`)));
    const result = await fetchEastmoneyKline('AAPL', period, 240);
    expect(result).toMatchObject({ adjustment: 'intraday', bars: [{ time }] });
  });

  it.each(['D', 'W', 'M'] as const)('preserves the US calendar date in %s history', async (period) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('cb({"data":{"klines":["2026-08-11,10,11,12,9,100"]}});')));
    const result = await fetchEastmoneyKline('AAPL', period);
    expect(result).toMatchObject({ adjustment: 'none', bars: [{ time: '2026-08-11' }] });
  });

  it('classifies retryable HTTP and malformed protocol responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 503 })));
    await expect(fetchEastmoneyKline('600519.SH', 'D', 22)).rejects.toMatchObject({ kind: 'transient', retryable: true, status: 503 });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>blocked</html>', { status: 200 })));
    await expect(fetchEastmoneyKline('600519.SH', 'D', 22)).rejects.toMatchObject({ kind: 'protocol', retryable: false });
  });
});
