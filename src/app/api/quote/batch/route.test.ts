const viewer = vi.hoisted(() => vi.fn(async () => 'admin'));
vi.mock('@/lib/sources/audience', async original => ({
  ...await original<typeof import('@/lib/sources/audience')>(), viewerLevel: viewer,
}));
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchDatagatewayRealtimeQuotes: vi.fn(),
  fallbackFetch: vi.fn(),
  fetchTwseQuotesBatch: vi.fn(),
  twseQuoteRetentionStart: vi.fn(),
  sourceNames: ['eastmoney'],
  paidConfigured: false,
  gatewayConfigured: true,
  paidDaily: vi.fn(),
  paidBasic: vi.fn(),
}));

vi.mock('@/lib/data/sources/datagateway-quote', () => ({
  isDatagatewayConfigured: () => mocks.gatewayConfigured,
  fetchDatagatewayRealtimeQuotes: mocks.fetchDatagatewayRealtimeQuotes,
}));

vi.mock('@/lib/data/sources/registry', () => ({
  quoteSourcesFor: () => mocks.sourceNames.map(name => ({ name, fetch: mocks.fallbackFetch })),
}));

vi.mock('@/lib/data/sources/twse', () => ({
  fetchTwseQuotesBatch: mocks.fetchTwseQuotesBatch,
  twseQuoteRetentionStart: mocks.twseQuoteRetentionStart,
}));

vi.mock('@/lib/data/sources/tushare-cached', () => ({
  isTushareConfigured: () => mocks.paidConfigured,
  fetchTushareDaily: mocks.paidDaily,
  fetchTushareDailyBasic: mocks.paidBasic,
}));

let GET: typeof import('./route')['GET'];
let KlineProviderError: typeof import('@/lib/data/kline/types')['KlineProviderError'];

function quote(ticker: string, source: string) {
  return {
    source,
    ticker,
    name: ticker,
    market: 'US' as const,
    currency: '$',
    price: 100,
    change: 1,
    change_pct: 1,
    open: 99,
    high: 101,
    low: 98,
    prev_close: 99,
    volume: 1000,
    amount: 100_000,
    amplitude: 3,
    market_cap: null,
    market_cap_label: '—',
    pe_ttm: null,
    pb: null,
    turnover: null,
    volume_ratio: null,
    updated_at: '2026-08-27T00:00:00.000Z',
    delayed: false,
  };
}

describe('GET /api/quote/batch DataGateway routing', () => {
  beforeEach(async () => {
    vi.resetModules();
    ({ KlineProviderError } = await import('@/lib/data/kline/types'));
    ({ GET } = await import('./route'));
    vi.clearAllMocks();
    mocks.twseQuoteRetentionStart.mockReset();
    mocks.sourceNames = ['eastmoney'];
    mocks.paidConfigured = false;
    mocks.gatewayConfigured = true;
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map([
      ['AAPL', quote('AAPL', 'datagateway-wind')],
    ]));
    mocks.fallbackFetch.mockImplementation(async (ticker: string) => quote(ticker, 'eastmoney'));
    mocks.fetchTwseQuotesBatch.mockResolvedValue(new Map());
  });

  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  it('pre-aborted request dispatches no providers', async () => {
    const c=new AbortController();c.abort(); const r=await GET(new Request('https://example.test/api/quote/batch?tickers=PREABORT', {signal:c.signal}));
    expect(r.status).toBe(503);expect(mocks.fetchDatagatewayRealtimeQuotes).not.toHaveBeenCalled();expect(mocks.fallbackFetch).not.toHaveBeenCalled();expect(mocks.fetchTwseQuotesBatch).not.toHaveBeenCalled();
  });
  it('disconnect discards late gateway results without writing cache or starting fallback', async () => {
    let deliver:(v:Map<string,ReturnType<typeof quote>>)=>void=()=>{};
    mocks.fetchDatagatewayRealtimeQuotes.mockImplementationOnce(()=>new Promise(resolve=>{deliver=resolve;}));
    const c=new AbortController();const pending=GET(new Request('https://example.test/api/quote/batch?tickers=DISCONNECT',{signal:c.signal}));await Promise.resolve();c.abort();
    expect((await pending).status).toBe(503);deliver(new Map([['DISCONNECT',quote('DISCONNECT','datagateway-wind')]])); await Promise.resolve();
    expect(mocks.fallbackFetch).not.toHaveBeenCalled();mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map());
    const body=await (await GET(new Request('https://example.test/api/quote/batch?tickers=DISCONNECT'))).json();expect(mocks.fetchDatagatewayRealtimeQuotes).toHaveBeenCalledTimes(2);expect(body.meta.selected_sources.DISCONNECT).toBe('eastmoney');
  });
  it('soft ticker budget preserves gateway success and stale cache with no later dispatch', async () => {
    vi.useFakeTimers();
    mocks.sourceNames=['eastmoney','sina','tencent','eodhd'];
    await GET(new Request('https://example.test/api/quote/batch?tickers=SLOWSTALE&_=1'));
    mocks.fallbackFetch.mockImplementation(()=>new Promise(()=>{}));
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map([['FASTPARTIAL',quote('FASTPARTIAL','datagateway-wind')]]));
    const pending=GET(new Request('https://example.test/api/quote/batch?tickers=FASTPARTIAL,SLOWSTALE,EMPTYBUDGET&_=1'));
    await vi.advanceTimersByTimeAsync(14_000);const response=await pending;const body=await response.json();
    expect(response.status).toBe(200);expect(body.meta.selected_sources).toEqual({FASTPARTIAL:'datagateway-wind',SLOWSTALE:'stale-cache'});expect(body.quotes.SLOWSTALE.delayed).toBe(true);expect(body.quotes.EMPTYBUDGET).toBe(null);expect(body.meta.failed).toBe(1);expect(body.meta.stale).toBe(1);
    const count=mocks.fallbackFetch.mock.calls.length;await vi.advanceTimersByTimeAsync(10_000);expect(mocks.fallbackFetch).toHaveBeenCalledTimes(count);expect(vi.getTimerCount()).toBe(0);
  });
  it('does not retry uncancellable paid helpers after timeout', async () => {
    vi.useFakeTimers(); mocks.paidConfigured=true; mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map()); mocks.fallbackFetch.mockResolvedValue(null);
    mocks.paidDaily.mockImplementation(()=>new Promise(()=>{}));mocks.paidBasic.mockImplementation(()=>new Promise(()=>{}));
    const pending=GET(new Request('https://example.test/api/quote/batch?tickers=600777.SH&_=1'));
    await vi.advanceTimersByTimeAsync(2700);expect((await pending).status).toBe(200);expect(mocks.paidDaily).toHaveBeenCalledTimes(1);expect(mocks.paidBasic).toHaveBeenCalledTimes(1);await vi.advanceTimersByTimeAsync(20_000);expect(mocks.paidDaily).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(0);
  });
  it('forwards route disconnect to TWSE and discards late provider results', async () => {
    let deliver:(v:Map<string,ReturnType<typeof quote>>)=>void=()=>{};let child:AbortSignal|undefined;
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map());mocks.fetchTwseQuotesBatch.mockImplementationOnce((_,signal)=>{child=signal;return new Promise(resolve=>{deliver=resolve;});});
    const c=new AbortController();const pending=GET(new Request('https://example.test/api/quote/batch?tickers=9115.TW',{signal:c.signal}));await new Promise(resolve=>setTimeout(resolve,0));expect(child).toBeInstanceOf(AbortSignal);c.abort();expect((await pending).status).toBe(503);expect(child!.aborted).toBe(true);
    deliver(new Map([['9115.TW',quote('9115.TW','twse')]]));await new Promise(resolve=>setTimeout(resolve,0));mocks.fetchTwseQuotesBatch.mockResolvedValue(new Map());
    const body=await (await GET(new Request('https://example.test/api/quote/batch?tickers=9115.TW'))).json();expect(body.quotes['9115.TW']).toBe(null);expect(body.meta.selected_sources['9115.TW']).toBeUndefined();
  });
  it('queries DataGateway once and falls back only for missing tickers', async () => {
    const response = await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL,MSFT&_=1'));
    const body = await response.json();

    expect(mocks.fetchDatagatewayRealtimeQuotes).toHaveBeenCalledTimes(1);
    expect(mocks.fetchDatagatewayRealtimeQuotes).toHaveBeenCalledWith(['AAPL', 'MSFT'], { signal: expect.any(AbortSignal) });
    expect(mocks.fallbackFetch).toHaveBeenCalledTimes(1);
    expect(mocks.fallbackFetch).toHaveBeenCalledWith('MSFT', expect.any(AbortSignal));
    expect(body.quotes.AAPL).toMatchObject({ source: 'datagateway-wind', ticker: 'AAPL' });
    expect(body.quotes.MSFT).toMatchObject({ source: 'eastmoney', ticker: 'MSFT' });
    expect(body.meta.selected_sources).toEqual({
      AAPL: 'datagateway-wind',
      MSFT: 'eastmoney',
    });
  });

  it.each([null, undefined])('falls back for a gateway key with no quote (%s), keeping valid preferred quotes', async missing => {
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map([
      ['AAPL', quote('AAPL', 'datagateway-wind')], ['MSFT', missing],
    ]));
    const response = await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL,msft&_=1'));
    const body = await response.json(); expect(response.status).toBe(200);
    expect(mocks.fallbackFetch).toHaveBeenCalledExactlyOnceWith('msft', expect.any(AbortSignal));
    expect(body.meta.selected_sources).toEqual({ AAPL: 'datagateway-wind', msft: 'eastmoney' });
    expect(body.meta.sources['datagateway-wind']).toMatchObject({ attempted: 2, succeeded: 1, failed: 1 });
    expect(body.quotes.msft).toMatchObject({ ticker: 'msft', source: 'eastmoney' });
    expect(body.quotes.MSFT).toBeUndefined();
    expect(body.meta.failed).toBe(0); expect(body.meta.stale).toBe(0);
  });
  it('routes null gateway TW quotes through one native fallback batch, for both missing symbols', async () => {
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map([['9211.TW', null], ['9212.TW', null]]));
    mocks.fetchTwseQuotesBatch.mockResolvedValue(new Map([['9211.TW', quote('9211.TW', 'twse')], ['9212.TW', quote('9212.TW', 'twse')]]));
    const response = await GET(new Request('https://example.test/api/quote/batch?tickers=9211.TW,9212.TW&_=1'));
    const body = await response.json(); expect(response.status).toBe(200);
    expect(mocks.fetchTwseQuotesBatch).toHaveBeenCalledExactlyOnceWith(['9211.TW', '9212.TW'], expect.any(AbortSignal));
    expect(mocks.fallbackFetch).not.toHaveBeenCalled(); expect(body.meta.failed).toBe(0);
    expect(body.meta.selected_sources).toEqual({ '9211.TW': 'twse', '9212.TW': 'twse' });
    expect(body.meta.sources['datagateway-wind']).toMatchObject({ attempted: 2, succeeded: 0, failed: 2 });
  });
  it('reports a failed ticker if gateway key is null and all configured public fallback results are empty', async () => {
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map([['MSFT', null]]));
    mocks.fallbackFetch.mockResolvedValue(null);
    const response = await GET(new Request('https://example.test/api/quote/batch?tickers=MSFT&_=1'));
    const body = await response.json(); expect(response.status).toBe(200);
    expect(mocks.fallbackFetch).toHaveBeenCalledTimes(2);
    expect(body.quotes.MSFT).toBeNull(); expect(body.meta.failed_tickers).toEqual(['MSFT']);
    expect(body.meta.failed).toBe(1); expect(body.meta.selected_sources.MSFT).toBeUndefined();
    expect(body.meta.sources['eastmoney']).toMatchObject({ attempted: 1, succeeded: 0, failed: 1, retries: 1 });
    expect(body.meta.stale).toBe(0);
    expect(body.meta.sources['datagateway-wind']).toMatchObject({ succeeded: 0, failed: 1 });
  });

  it('falls back after one bounded DataGateway attempt', async () => {
    mocks.fetchDatagatewayRealtimeQuotes.mockRejectedValue(
      Object.assign(new Error('timed out'), { kind: 'transient', retryable: true }),
    );

    const response = await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL&_=1'));
    const body = await response.json();

    expect(mocks.fetchDatagatewayRealtimeQuotes).toHaveBeenCalledTimes(1);
    expect(mocks.fallbackFetch).toHaveBeenCalledTimes(1);
    expect(body.quotes.AAPL).toMatchObject({ source: 'eastmoney', ticker: 'AAPL' });
    expect(body.meta.sources['datagateway-wind']).toMatchObject({ attempted: 1, failed: 1, retries: 0 });
  });
  it('reaches paid fallback within the ticker budget after all three free providers hang', async () => {
    vi.useFakeTimers(); mocks.sourceNames = ['eastmoney', 'sina', 'tencent']; mocks.paidConfigured = true;
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map()); mocks.fallbackFetch.mockImplementation(() => new Promise(() => {}));
    mocks.paidDaily.mockResolvedValue([]); mocks.paidBasic.mockResolvedValue(null);
    const pending = GET(new Request('https://example.test/api/quote/batch?tickers=600778.SH&_=1'));
    await vi.advanceTimersByTimeAsync(7500); const body = await (await pending).json();
    expect(mocks.fallbackFetch).toHaveBeenCalledTimes(3); expect(mocks.paidDaily).toHaveBeenCalledOnce(); expect(mocks.paidBasic).toHaveBeenCalledOnce();
    for (const source of mocks.sourceNames) expect(body.meta.sources[source].retries).toBe(0);
    expect(body.quotes['600778.SH']).toBeNull(); expect(vi.getTimerCount()).toBe(0);
  });
  it('does not start paid fallback after cancellation during hanging free providers', async () => {
    vi.useFakeTimers(); mocks.sourceNames = ['eastmoney', 'sina', 'tencent']; mocks.paidConfigured = true;
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map()); mocks.fallbackFetch.mockImplementation(() => new Promise(() => {}));
    const c = new AbortController(); const pending = GET(new Request('https://example.test/api/quote/batch?tickers=600779.SH&_=1', { signal: c.signal }));
    await vi.advanceTimersByTimeAsync(3000); c.abort(); expect((await pending).status).toBe(503);
    expect(mocks.paidDaily).not.toHaveBeenCalled(); expect(mocks.paidBasic).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
  });

  it('does not renew an old TWSE module-cache hit in the route cache', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map());
    const original = quote('9401.TW', 'twse');
    mocks.fetchTwseQuotesBatch.mockResolvedValue(new Map([['9401.TW', original]]));
    mocks.twseQuoteRetentionStart.mockImplementation(value => value === original ? 1000 : undefined);
    await GET(new Request('https://example.test/api/quote/batch?tickers=9401.TW&_=1'));
    clock.mockReturnValue(60_000);
    await GET(new Request('https://example.test/api/quote/batch?tickers=9401.TW&_=1'));
    clock.mockReturnValue(62_000);
    const body = await (await GET(new Request('https://example.test/api/quote/batch?tickers=9401.TW'))).json();
    expect(body.meta.selected_sources['9401.TW']).toBe('twse'); expect(mocks.fetchTwseQuotesBatch).toHaveBeenCalledTimes(3);
    expect(mocks.twseQuoteRetentionStart).toHaveBeenCalledWith(original);
  });
  it('does not let an older in-flight route overwrite a newer route cache result', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    let deliver: (value: Map<string, ReturnType<typeof quote>>) => void = () => {};
    mocks.fetchDatagatewayRealtimeQuotes.mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }))
      .mockResolvedValueOnce(new Map([['CACHEORDER', { ...quote('CACHEORDER', 'datagateway-wind'), price: 102 }]]));
    const older = GET(new Request('https://example.test/api/quote/batch?tickers=CACHEORDER&_=1'));
    await Promise.resolve();
    expect(mocks.fetchDatagatewayRealtimeQuotes).toHaveBeenCalledOnce(); // Dispatch established before advancing the clock.
    clock.mockReturnValue(2000);
    await GET(new Request('https://example.test/api/quote/batch?tickers=CACHEORDER&_=1'));
    clock.mockReturnValue(4900); deliver(new Map([['CACHEORDER', { ...quote('CACHEORDER', 'datagateway-wind'), price: 101 }]])); await older;
    const body = await (await GET(new Request('https://example.test/api/quote/batch?tickers=CACHEORDER'))).json();
    expect(body.meta.selected_sources.CACHEORDER).toBe('cache'); expect(body.quotes.CACHEORDER.price).toBe(102);
  });
  it('counts in-flight time and ignores wall-clock rollback for route retention', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const wall = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_000_000);
    let deliver: (value: Map<string, ReturnType<typeof quote>>) => void = () => {};
    mocks.fetchDatagatewayRealtimeQuotes.mockImplementationOnce(() => new Promise(resolve => { deliver = resolve; }));
    const pending = GET(new Request('https://example.test/api/quote/batch?tickers=CACHETIME&_=1'));
    await Promise.resolve();
    clock.mockReturnValue(4900); deliver(new Map([['CACHETIME', quote('CACHETIME', 'datagateway-wind')]])); await pending;
    wall.mockReturnValue(1); clock.mockReturnValue(61_000);
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map([['CACHETIME', quote('CACHETIME', 'datagateway-wind')]]));
    const body = await (await GET(new Request('https://example.test/api/quote/batch?tickers=CACHETIME'))).json();
    expect(body.meta.selected_sources.CACHETIME).toBe('datagateway-wind'); expect(mocks.fetchDatagatewayRealtimeQuotes).toHaveBeenCalledTimes(2);
  });

  it('emits one bounded typed miss before successful fallbacks, with stage-only duration', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    vi.spyOn(Date, 'now').mockReturnValue(9000);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.fetchDatagatewayRealtimeQuotes.mockImplementationOnce(async () => {
      clock.mockReturnValue(1125);
      throw new KlineProviderError('protocol', 'Bearer SECRET https://private.invalid AAPL issuer-42', false, 403);
    });
    const logsAtFallback: number[] = [];
    mocks.fallbackFetch.mockImplementation(async (ticker: string) => {
      logsAtFallback.push(warn.mock.calls.length);
      clock.mockReturnValue(4000); // fallback cost must not enter gateway duration
      return quote(ticker, 'eastmoney');
    });
    const body = await (await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL,MSFT&_=1'))).json();
    expect(body.meta.failed).toBe(0);
    expect(logsAtFallback).toEqual([1, 1]);
    expect(warn).toHaveBeenCalledExactlyOnceWith('quote datagateway miss', {
      requested_count: 2, usable_count: 0, missing_count: 2, attempts: 1,
      failure_kind: 'protocol', http_status: 403, duration_ms: 125,
    });
    expect(body.meta.selected_sources).toEqual({ AAPL: 'eastmoney', MSFT: 'eastmoney' });
    // Existing public counters remain per symbol, including the duration sum.
    expect(body.meta.sources['datagateway-wind']).toEqual({ attempted: 2, succeeded: 0, failed: 2, retries: 0, duration_ms: 250 });
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/SECRET|private|AAPL|MSFT|issuer/);
  });

  it.each(['empty', 'partial'] as const)('reports a configured %s result once, before fallback', async outcome => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const hits = outcome === 'partial' ? new Map([['AAPL', quote('AAPL', 'datagateway-wind')]]) : new Map();
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(hits);
    const body = await (await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL,MSFT&_=1'))).json();
    expect(warn).toHaveBeenCalledExactlyOnceWith('quote datagateway miss', {
      requested_count: 2, usable_count: hits.size, missing_count: 2 - hits.size, attempts: 1,
      failure_kind: outcome, http_status: null, duration_ms: expect.any(Number),
    });
    expect(body.meta.failed).toBe(0);
    expect(body.meta.sources['datagateway-wind'].succeeded).toBe(hits.size);
  });

  it('does not infer a category or status from untyped error text or properties', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.fetchDatagatewayRealtimeQuotes.mockRejectedValue(Object.assign(new Error('HTTP 403 timeout SECRET'), { kind: 'protocol', status: 403 }));
    const body = await (await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL&_=1'))).json();
    expect(warn).toHaveBeenCalledExactlyOnceWith('quote datagateway miss', expect.objectContaining({ failure_kind: 'unknown', http_status: null }));
    expect(body.meta.selected_sources.AAPL).toBe('eastmoney');
  });

  it.each(['throw', 'reject'] as const)('preserves fallback and fresh cache if diagnostic logging fails (%s)', async mode => {
    vi.spyOn(console, 'warn').mockImplementation(() => {
      if (mode === 'throw') throw new Error('logger failed');
      return Promise.reject(new Error('logger rejected')) as never;
    });
    mocks.fetchDatagatewayRealtimeQuotes.mockResolvedValue(new Map());
    const first = await (await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL&_=1'))).json();
    const second = await (await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL'))).json();
    expect(first.meta.selected_sources.AAPL).toBe('eastmoney');
    expect(second.meta.selected_sources.AAPL).toBe('cache');
    expect(mocks.fetchDatagatewayRealtimeQuotes).toHaveBeenCalledOnce();
    expect(mocks.fallbackFetch).toHaveBeenCalledOnce();
  });

  it('emits no miss for a full hit, fresh cache, unconfigured gateway or empty request', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL&_=1'));
    await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL'));
    mocks.gatewayConfigured = false;
    await GET(new Request('https://example.test/api/quote/batch?tickers=MSFT&_=1'));
    await GET(new Request('https://example.test/api/quote/batch?tickers='));
    expect(warn).not.toHaveBeenCalled();
  });

  it('measures gateway duration before fallbacks and sums that stage once per requested symbol', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const wall = vi.spyOn(Date, 'now').mockReturnValue(1000);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.fetchDatagatewayRealtimeQuotes.mockImplementationOnce(async () => {
      clock.mockReturnValue(1125);
      wall.mockReturnValue(1125);
      return new Map();
    });
    mocks.fallbackFetch.mockImplementation(async (ticker: string) => {
      clock.mockReturnValue(6000);
      wall.mockReturnValue(6000);
      return quote(ticker, 'eastmoney');
    });
    const body = await (await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL,MSFT&_=1'))).json();
    expect(body.meta.sources['datagateway-wind'].duration_ms).toBe(250);
  });

  it.each([
    ['rate_limited', 429, 'rate_limited', 429],
    ['transient', 503, 'transient', 503],
    ['invalid_data', undefined, 'invalid_data', null],
    ['SECRET', 403, 'unknown', 403],
    ['protocol', 200, 'protocol', null],
    ['protocol', 600, 'protocol', null],
    ['protocol', 403.5, 'protocol', null],
    ['protocol', Number.NaN, 'protocol', null],
  ])('allowlists typed diagnostic kind/status (%s, %s)', async (kind, status, expectedKind, expectedStatus) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new KlineProviderError('protocol', 'SECRET private payload', false, status as number | undefined);
    Object.assign(error, { kind }); // runtime input can violate the TypeScript union
    mocks.fetchDatagatewayRealtimeQuotes.mockRejectedValue(error);
    const body = await (await GET(new Request('https://example.test/api/quote/batch?tickers=AAPL&_=1'))).json();
    expect(body.meta.failed).toBe(0);
    expect(warn).toHaveBeenCalledExactlyOnceWith('quote datagateway miss', {
      requested_count: 1, usable_count: 0, missing_count: 1, attempts: 1,
      failure_kind: expectedKind, http_status: expectedStatus, duration_ms: expect.any(Number),
    });
  });

  it('reports the source deadline by its error name, without retrying the gateway', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.fetchDatagatewayRealtimeQuotes.mockImplementation(() => new Promise(() => {}));
    const pending = GET(new Request('https://example.test/api/quote/batch?tickers=AAPL&_=1'));
    await vi.advanceTimersByTimeAsync(5000);
    const body = await (await pending).json();
    expect(body.meta.selected_sources.AAPL).toBe('eastmoney');
    expect(mocks.fetchDatagatewayRealtimeQuotes).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledExactlyOnceWith('quote datagateway miss', expect.objectContaining({ failure_kind: 'timeout', http_status: null }));
  });

  it('does not log a gateway miss or dispatch fallback after request cancellation', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.fetchDatagatewayRealtimeQuotes.mockImplementation(() => new Promise(() => {}));
    const controller = new AbortController();
    const pending = GET(new Request('https://example.test/api/quote/batch?tickers=AAPL&_=1', { signal: controller.signal }));
    controller.abort();
    expect((await pending).status).toBe(503);
    expect(warn).not.toHaveBeenCalled();
    expect(mocks.fallbackFetch).not.toHaveBeenCalled();
  });

});
