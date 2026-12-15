import { admitSec, secGet } from '@/lib/sources/sec-transport';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseSecCompanyTickersExchange } from '@/lib/research/entity-keys/parsers';
import { getAdminSupabase } from '@/lib/supabase/admin';
import type { NormalizedSecurity, SecuritySnapshot } from '../model';
import { buildAliases } from '../normalize';

type Listing = NormalizedSecurity & { metadata: { cik: string } };
const source = 'sec_company_tickers_exchange';
const exchanges = new Map<string, Listing['exchange']>([['NASDAQ', 'NASDAQ'], ['NYSE', 'NYSE'], ['NYSE AMERICAN', 'AMEX'], ['AMEX', 'AMEX']] as const);

export function parseListings(text: string, asOf: string): Listing[] {
  const { rows, rejected } = parseSecCompanyTickersExchange(text);
  if (rejected.length) throw new Error('Malformed SEC ticker rows');
  const listings = new Map<string, Listing>();
  for (const row of rows) {
    const exchange = exchanges.get(row.exchange.toUpperCase());
    if (!exchange) continue;
    // The SEC file uses hyphens for share classes. Never strip a class as a vendor suffix.
    const ticker = row.ticker.toUpperCase().replace(/[/-]/g, '.');
    if (!/^[A-Z][A-Z0-9.]{0,7}$/.test(ticker)) continue;
    if (listings.has(ticker)) throw new Error('Ambiguous SEC ticker');
    listings.set(ticker, {
      ticker, symbol: ticker, name: row.name, name_en: row.name, full_name: row.name,
      pinyin: null, market: 'US', exchange, asset_type: 'stock', fund_subtype: null,
      instrument_form: ticker.includes('.') ? 'share_class' : 'common_stock',
      currency: 'USD', country_code: null, industry: null, list_status: 'listed',
      list_date: null, delist_date: null, is_active: true, source,
      source_updated_at: asOf + 'T00:00:00.000Z', metadata: { cik: row.cik },
    });
  }
  return [...listings.values()];
}

export async function fetchListings(asOf: string, request = fetch) {
  const agent = process.env.EDGAR_USER_AGENT?.trim();
  if (!agent || !/^.+\s+[^\s@]+@[^\s@]+\.[^\s@]+$/.test(agent)) throw new Error('Invalid EDGAR_USER_AGENT');
  await admitSec();
  const response = await secGet('https://www.sec.gov/files/company_tickers_exchange.json', {
    fetch: request, userAgent: agent, signal: AbortSignal.timeout(30_000), redirect: 'error',
  });
  if (!response.ok) throw new Error('SEC directory unavailable');
  return parseListings(await response.text(), asOf);
}

type Scope = 'us_sec_listed' | 'us_sec_revenue_top500' | 'us_china';
export function secSnapshot(scope: Scope, securities: Listing[], asOf: string): SecuritySnapshot {
  const memberSource = scope === 'us_china' ? 'sec_submissions' : scope === 'us_sec_listed' ? source : 'edgar';
  return {
    source: memberSource, scope, asOf, securities, aliases: securities.flatMap(buildAliases),
    memberships: securities.map(({ ticker }, i) => ({
      ticker, universe: scope, rank: scope === 'us_sec_revenue_top500' ? i + 1 : null,
      market_cap_usd: null, as_of_date: asOf, is_active: true, source: memberSource,
    })),
  };
}

// Use the first listed class in file order, consistent with planSecLoad.
export function primaryListings(rows: Listing[]) {
  const byCik = new Map<string, Listing>();
  for (const row of rows) if (!byCik.has(row.metadata.cik)) byCik.set(row.metadata.cik, row);
  return byCik;
}

export async function revenueLeaders(rows: Listing[], asOf: string) {
  const primary = primaryListings(rows);
  const { data, error } = await (getAdminSupabase() as any).rpc('sec_revenue_leaders', {
    p_ciks: [...primary.keys()], p_as_of: asOf,
  });
  if (error || !data) throw new Error('SEC revenue unavailable');
  return (data as { cik: string; rank_no: number }[])
    .sort((a, b) => a.rank_no - b.rank_no).map(({ cik }) => {
      const listing = primary.get(cik);
      if (!listing) throw new Error('Unknown SEC issuer');
      return listing;
    });
}

interface Submission {
  cik: string;
  stateOfIncorporation?: string;
  stateOfIncorporationDescription?: string;
  addresses?: { business?: { stateOrCountry?: string; stateOrCountryDescription?: string; country?: string } };
}

export function basedInChina(info: Submission) {
  const office = info.addresses?.business;
  return [info.stateOfIncorporation, info.stateOfIncorporationDescription,
    office?.stateOrCountry, office?.stateOrCountryDescription, office?.country]
    .some(value => /^(F4|CN|CHN|CHINA)$/i.test(value?.trim() ?? ''));
}

// Read the operator's unpacked SEC submissions bulk archive, never thousands of HTTP calls.
// A missing or mismatched file aborts the snapshot instead of silently retiring members.
export async function chinaListings(rows: Listing[], dir = process.env.SEC_SUBMISSIONS_DIR) {
  if (!dir) throw new Error('SEC_SUBMISSIONS_DIR required');
  const members: Listing[] = [];
  for (const [cik, listing] of primaryListings(rows)) {
    const padded = cik.padStart(10, '0');
    const info: Submission = JSON.parse(await readFile(join(dir, 'CIK' + padded + '.json'), 'utf8'));
    if (String(info.cik).padStart(10, '0') !== padded) throw new Error('SEC submissions identity mismatch');
    if (basedInChina(info)) members.push(listing);
  }
  return members;
}
