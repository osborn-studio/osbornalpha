import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as flows } from './flows/[ticker]/route';
import { GET as holders } from './holders/[ticker]/route';
import { GET as consensus } from './consensus/[ticker]/route';
import { GET as calendar } from './calendar/[ticker]/route';
import { GET as calendars } from './calendar/batch/route';
import { GET as financials } from './financials/[ticker]/route';
import { GET as quote } from './quote/[ticker]/route';
import { GET as batch } from './quote/batch/route';
import { SOURCE_CATALOG } from '@/lib/sources/catalog';

const m = vi.hoisted(() => ({
  viewer: vi.fn(), read: vi.fn(async () => []),
  headline: vi.fn(async () => ({ price: 42 })),
  gateway: vi.fn(async () => new Map([['600519.SH', {price: 77}]])),
  taiwan: vi.fn(async () => new Map()),
}));
vi.mock('@/lib/sources/audience', async original => ({
  ...await original<typeof import('@/lib/sources/audience')>(), viewerLevel: m.viewer,
}));
vi.mock('@/lib/i18n/server', () => ({ getRequestLocale: async () => 'en' }));
vi.mock('@/lib/data/sources/tushare-cached', () => ({
  isTushareConfigured: () => true, fetchTushareDaily: m.read, fetchTushareDailyBasic: m.read,
  fetchTushareFinaIndicator: m.read, fetchTushareIncome: m.read, fetchTushareBalance: m.read,
  fetchTushareCashflow: m.read, fetchTushareNorthboundTop10: m.read, fetchTushareLimitList: m.read,
  fetchTushareTopHolders: m.read, fetchTushareFloatHolders: m.read, fetchTushareReportRc: m.read,
  fetchTushareDisclosureDate: m.read, fetchTushareForecast: m.read, fetchTushareDividend: m.read,
  fetchTushareShareFloat: m.read,
}));
vi.mock('@/lib/data/sources/registry', () => ({
  quoteSourcesFor: () => [{ name: 'eastmoney', fetch: m.headline }],
}));
vi.mock('@/lib/data/sources/datagateway-quote', () => ({
  isDatagatewayConfigured: () => true, fetchDatagatewayRealtimeQuotes: m.gateway,
}));
vi.mock('@/lib/data/sources/twse', () => ({ fetchTwseQuotesBatch: m.taiwan }));

const request = () => new Request('https://example.test/?tickers=600519.SH,2330.TW');
const ctx = { params: Promise.resolve({ ticker: '600519.SH' }) };
beforeEach(() => vi.clearAllMocks());
describe.each(Object.entries({ flows, holders, consensus, calendar, calendars, financials, quote, batch }))(
  '%s', (name, get) => {
    it.each(['admin', 'signed_in', 'anon'])('checks %s before accessing providers', async viewer => {
      m.viewer.mockResolvedValue(viewer);
      const response = await get(request(), ctx);
      if (viewer === 'admin') {
        expect(response.status).toBe(200);
        expect(name === 'batch' ? m.gateway : name === 'quote' ? m.headline : m.read).toHaveBeenCalled();
        expect(response.headers.get('cache-control')).toBe('private, no-store');
      } else {
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: 'source_restricted' });
        for (const provider of [m.read, m.gateway, m.taiwan, m.headline]) expect(provider).not.toHaveBeenCalled();
      }
      expect(m.viewer).toHaveBeenCalledOnce();
    });
  },
);

it('isolates a warm gateway quote from a viewer allowed only Eastmoney', async () => {
  m.viewer.mockResolvedValueOnce('admin').mockResolvedValue('anon');
  const req = () => new Request('https://example.test/?tickers=600519.SH');
  expect((await (await batch(req())).json()).quotes['600519.SH'].price).toBe(77);
  vi.clearAllMocks();
  const cap = SOURCE_CATALOG.find(s => s.id === 'eastmoney')!.capabilities.find(c => c.domain === 'quote')!;
  const previous = cap.audience;
  try {
    cap.audience = 'public';
    expect((await (await batch(req())).json()).quotes['600519.SH'].price).toBe(42);
    expect((await (await quote(req(), ctx)).json()).supplemented).toEqual([]);
    expect(m.gateway).not.toHaveBeenCalled();
    expect(m.read).not.toHaveBeenCalled();
  } finally {
    cap.audience = previous;
  }
});
