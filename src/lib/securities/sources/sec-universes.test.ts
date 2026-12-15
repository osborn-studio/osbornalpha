import { afterEach, expect, it, vi } from 'vitest';
import { basedInChina, fetchListings, parseListings, primaryListings, secSnapshot } from './sec-universes';
import { validateSecuritySnapshot } from '../sync/validate';
import { quarterStart } from '../us-scopes';

const date = '2026-11-19';
const directory = JSON.stringify({
  fields: ['name', 'ticker', 'exchange', 'cik'],
  data: [['Example', 'ZZQ-A', 'Nasdaq', 9111111], ['Example', 'ZZQ-B', 'Nasdaq', 9111111],
    ['Other', 'ZZR', 'NYSE', 9111112], ['Outside', 'ZZS', 'OTC', 9111113]],
});

afterEach(() => vi.unstubAllEnvs());

it('requires a declared SEC identity before network access and normalizes classes', async () => {
  const send = vi.fn(async () => new Response(directory));
  vi.stubEnv('EDGAR_USER_AGENT', 'missing contact');
  await expect(fetchListings(date, send)).rejects.toThrow('EDGAR_USER_AGENT');
  expect(send).not.toHaveBeenCalled();
  const agent = 'Synthetic/1 ' + ['fixture', 'example.invalid'].join('@');
  vi.stubEnv('EDGAR_USER_AGENT', agent);
  const rows = await fetchListings(date, send);
  expect(send).toHaveBeenCalledWith(expect.stringContaining('company_tickers_exchange.json'),
    expect.objectContaining({ headers: { 'User-Agent': agent } }));
  expect(rows.map(r => r.ticker)).toEqual(['ZZQ.A', 'ZZQ.B', 'ZZR']);
  expect(primaryListings(rows).get('9111111')?.ticker).toBe('ZZQ.A');
  expect(() => parseListings(directory.replace('ZZQ-B', 'ZZQ-A'), date)).toThrow('Ambiguous');
  const snapshot = secSnapshot('us_sec_revenue_top500', [...primaryListings(rows).values()], date);
  expect(snapshot.memberships[0]).toMatchObject({ rank: 1, source: 'edgar', market_cap_usd: null });
  expect(validateSecuritySnapshot(snapshot).accepted).toBe(false);
});

it('uses incorporation or principal office and tolerates absent fields', () => {
  const cik = '9111111';
  expect(basedInChina({ cik, stateOfIncorporation: 'F4' })).toBe(true);
  expect(basedInChina({ cik, addresses: { business: { stateOrCountryDescription: 'China' } } })).toBe(true);
  expect(basedInChina({ cik, stateOfIncorporation: 'DE' })).toBe(false);
  expect(basedInChina({ cik })).toBe(false);
});

it('uses calendar quarters across year boundaries', () => {
  expect(quarterStart(date)).toBe('2026-10-01');
  expect(quarterStart('2027-01-01')).toBe('2027-01-01');
});
