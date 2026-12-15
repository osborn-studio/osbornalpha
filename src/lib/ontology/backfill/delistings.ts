import { selectAll, TableError, type TableClient } from '../../db/table-client';
import { candidateEntries, createReport, record, type ApplyOptions } from './report';
import { uuid5 } from './uuid5';

const namespace = '470e5d82-3eee-4d6b-a736-2a763ff57f68';
const sourceTable = 'industry_security_delistings';
const venues = new Map([['SH','XSHG'], ['SZ','XSHE'], ['BJ','BJSE']]);

// TableClient has no delete. Only the two parent rows can need race cleanup.
export type DelistingClient = TableClient & {
  delete?(table: 'listings' | 'instruments', id: string): Promise<void>;
};

type Source = { ts_code: string; delist_date: string; raw_hash: string; observed_at: string; batch_id: string };
type Window = { valid_from: string | null; valid_to: string | null };
type Assignment = Window & { id: string; value: string; target_id: string };
type Stock = { ticker: string; market: string; asset_type: string; list_status: string; delist_date: string | null };

export async function loadDelistingInputs(client: TableClient, asOf: string) {
  const [scheme] = await selectAll(client, 'identifier_schemes', { code: 'OSA_TICKER' }, 'code');
  if (!scheme?.pattern || typeof scheme.pattern !== 'string') throw new Error('missing OSA_TICKER pattern');
  return {
    asOf, pattern: scheme.pattern,
    exchanges: await selectAll(client, 'exchanges', { country: 'CN' }, 'mic'),
    sources: await selectAll(client, sourceTable, {}, 'ts_code') as Source[],
    stocks: await selectAll(client, 'stocks_universe', {}, 'ticker') as Stock[],
    tickers: await selectAll(client, 'identifiers', { scheme: 'OSA_TICKER' }, 'id') as Assignment[],
    locals: await selectAll(client, 'identifiers', { scheme: 'EXCH_LOCAL' }, 'id') as Assignment[],
  };
}

function byValue(rows: Assignment[]) {
  const index = new Map<string, Assignment[]>();
  for (const row of rows) {
    const group = index.get(row.value) ?? [];
    group.push(row);
    index.set(row.value, group);
  }
  return index;
}

function conflict(ts_code: string, end: string, other?: Assignment) {
  return { ts_code, candidate: { valid_from: null, valid_to: end },
    existing: other ? { valid_from: other.valid_from, valid_to: other.valid_to } : null };
}

export function planDelistings(input: Awaited<ReturnType<typeof loadDelistingInputs>>) {
  const { asOf, stocks } = input;
  const universe = new Map(stocks.map(s => [s.ticker, s]));
  const exchanges = new Map(input.exchanges.map(e => [e.mic, e.id]));
  const pattern = new RegExp(input.pattern);
  const tickers = byValue(input.tickers);
  const locals = byValue(input.locals);
  const report = createReport(['in_universe','delist_date_conflict','invalid_code','already_done',
    'code_reused_overlap','local_code_conflict','planned','written','deferred']);
  const listed_past_delist_date = stocks
    .filter(s => s.list_status === 'listed' && s.delist_date && s.delist_date <= asOf)
    .map(({ ticker, market, asset_type, delist_date }) => ({ ticker, market, asset_type, delist_date }));
  const candidates = [];
  for (const row of [...input.sources].sort((a,b) => a.ts_code.localeCompare(b.ts_code))) {
    const { ts_code, delist_date, raw_hash, observed_at, batch_id } = row;
    const stock = universe.get(ts_code);
    if (stock) {
      record(report, 'in_universe', { ts_code });
      if (stock.delist_date !== delist_date) {
        record(report, 'delist_date_conflict', { ts_code, delist_date, universe_delist_date: stock.delist_date });
      }
      continue;
    }
    const mic = venues.get(ts_code.slice(7));
    const exchange_id = mic && exchanges.get(mic);
    if (!pattern.test(ts_code) || !/^[0-9]{6}\.[A-Z]{2}$/.test(ts_code) || !exchange_id) {
      record(report, 'invalid_code', { ts_code });
      continue;
    }
    const id = (kind: string) => uuid5(namespace, `delisting:${ts_code}:${kind}`);
    const instrument = { id: id('instrument'), instrument_type: 'equity', issuer_id: null,
      name_zh: null, name_en: null, currency: 'CNY', status: null };
    const listing = { id: id('listing'), instrument_id: instrument.id, exchange_id, trading_currency: 'CNY',
      status: 'delisted', valid_from: null, valid_to: delist_date };
    const assignment = { target_type: 'Listing', target_id: listing.id, valid_from: null, valid_to: delist_date,
      valid_from_method: null, valid_to_method: 'delisting', is_primary: false, source: 'backfill_delisting',
      provenance: { backfill: 'B3', table: sourceTable, raw_hash, observed_at, batch_id } };
    const ticker = { ...assignment, id: id('OSA_TICKER'), scheme: 'OSA_TICKER', value: ts_code };
    const local = { ...assignment, id: id('EXCH_LOCAL'), scheme: 'EXCH_LOCAL', value: ts_code.slice(0,6) };
    // A nonempty window intersects (-infinity, delist_date) iff it starts before the end.
    const overlaps = (a: Assignment) => a.valid_from === null || a.valid_from < delist_date;
    const existing = tickers.get(ts_code) ?? [];
    const other = existing.find(a => a.target_id !== listing.id && overlaps(a));
    if (other) {
      record(report, 'code_reused_overlap', conflict(ts_code, delist_date, other));
      continue;
    }
    const hasTicker = existing.some(a => a.id === ticker.id && a.target_id === listing.id);
    const localMatch = locals.get(local.value)?.find(overlaps);
    // Missing local without a collision means an interrupted run can resume.
    if (hasTicker && localMatch) {
      record(report, 'already_done', { ts_code });
      continue;
    }
    candidates.push({ instrument, listing, ticker, local, hasTicker, localMatch });
  }
  return { candidates, report: { ...report, asOf, listed_past_delist_date } };
}

export async function applyDelistings(client: DelistingClient, plan: ReturnType<typeof planDelistings>,
  opts: ApplyOptions = {}) {
  const report = { ...structuredClone(plan.report), mode: opts.apply ? 'apply' : 'dry-run' };
  const limit = opts.limit ?? plan.candidates.length;
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('invalid limit');
  for (const [index, item] of candidateEntries(plan.candidates, opts)) {
    const { instrument, listing, ticker, local, hasTicker, localMatch } = item;
    const ts_code = ticker.value;
    if (index >= limit) {
      record(report, 'deferred', { ts_code });
      continue;
    }
    if (!opts.apply) {
      record(report, 'planned', { ts_code });
      if (localMatch) record(report, 'local_code_conflict', conflict(ts_code, listing.valid_to, localMatch));
      continue;
    }
    if (!hasTicker) {
      await client.upsert('instruments', instrument, 'id');
      await client.upsert('listings', listing, 'id');
      try {
        await client.insert('identifiers', ticker);
      } catch (error) {
        if (!(error instanceof TableError) || error.code !== '23P01' || !client.delete) throw error;
        const winners = await selectAll(client, 'identifiers', { scheme: ticker.scheme, value: ts_code }, 'id') as Assignment[];
        const winner = winners.find(a => a.valid_from === null || a.valid_from < listing.valid_to);
        if (winner?.target_id === listing.id) {
          record(report, 'already_done', { ts_code });
          continue;
        }
        await client.delete('listings', listing.id);
        await client.delete('instruments', instrument.id);
        record(report, 'code_reused_overlap', conflict(ts_code, listing.valid_to, winner));
        continue;
      }
    }
    try {
      await client.insert('identifiers', local);
    } catch (error) {
      if (!(error instanceof TableError) || error.code !== '23P01') throw error;
      record(report, 'local_code_conflict', { ts_code, symbol: local.value });
    }
    record(report, 'written', { ts_code });
  }
  return report;
}
