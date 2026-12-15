import { callRpc, type TableClient } from '../db/table-client';
import type { CoreMarket } from '../securities/model';
import { inferCoreMarket, normalizeSecurityTicker } from '../securities/ticker';

type Target = { target_type: string; target_id: string };

export async function resolveIdentifier(db: TableClient, scheme: string, value: string, asOf?: string): Promise<Target | null> {
  const rows = await callRpc(db, 'resolve_identifier', {
    p_scheme: scheme, p_value: value, ...(asOf === undefined ? {} : { p_as_of: asOf }),
  }) as Target[];
  return rows[0] ?? null;
}

// Keep asOf third. Without a fourth-argument market, infer A (including SH prefixes),
// HK (short numeric codes) or US with the same parser as security discovery.
export async function listingForTicker(db: TableClient, ticker: string, asOf?: string, market?: CoreMarket): Promise<string | null> {
  const venue = market ?? inferCoreMarket(ticker);
  const normalized = venue && normalizeSecurityTicker(ticker, venue);
  if (!normalized) return null;
  const target = await resolveIdentifier(db, 'OSA_TICKER', normalized, asOf);
  return target?.target_type === 'Listing' ? target.target_id : null;
}

export async function tickerForListing(db: TableClient, listingId: string, asOf?: string): Promise<string | null> {
  return await callRpc(db, 'ticker_for_listing', {
    p_listing_id: listingId, ...(asOf === undefined ? {} : { p_as_of: asOf }),
  }) as string | null;
}
