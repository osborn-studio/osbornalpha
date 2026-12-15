import { callRpc, TableError, type TableClient } from '../../db/table-client';
import type { DualCounterPair, parseDualCounters } from '../../entities/identifiers/hkex-list';
import { candidateEntries, createReport, record, type ApplyOptions } from './report';

type Workbook = ReturnType<typeof parseDualCounters>;
type Side = { currency: string | null; listing: string | null; instrument: string | null; issuer: string | null };
type Entry = { pair: DualCounterPair; hkd: Side | null; rmb: Side | null; identifiers: number; memberships: number };
const equity = (pair: DualCounterPair) => pair.category?.toLowerCase() === 'equity';

export async function loadDualCounterInputs(client: TableClient, workbook: Workbook) {
  async function side(code: string): Promise<Side | null> {
    const [stock] = await client.select('stocks_universe', { ticker: code + '.HK' });
    if (!stock) return null;
    const [listing] = stock.listing_id ? await client.select('listings', { id: stock.listing_id }) : [];
    const [instrument] = listing ? await client.select('instruments', { id: listing.instrument_id }) : [];
    return {
      currency: stock.currency as string | null, listing: listing?.id as string ?? null,
      instrument: instrument?.id as string ?? null, issuer: instrument?.issuer_id as string ?? null,
    };
  }
  const entries: Entry[] = [];
  for (const pair of workbook.pairs) {
    const hkd = equity(pair) ? await side(pair.hkdCode) : null;
    const rmb = equity(pair) ? await side(pair.rmbCode) : null;
    const former = rmb?.instrument;
    const entry = { pair, hkd, rmb, identifiers: 0, memberships: 0 };
    if (former && hkd?.instrument && hkd.instrument !== former) {
      entry.identifiers = await client.count('identifiers', { target_type:'Instrument', target_id:former });
      entry.memberships = await client.count('index_memberships', { instrument_id:former });
    }
    entries.push(entry);
  }
  return { sha256: workbook.sha256, issues: workbook.issues, otherCurrencyRefs: workbook.otherCurrencyRefs, entries };
}

function classify({ pair, hkd, rmb, identifiers, memberships }: Entry) {
  if (!equity(pair)) return { outcome:'out_of_scope' };
  const hkdTicker = pair.hkdCode + '.HK', rmbTicker = pair.rmbCode + '.HK';
  if (!hkd?.instrument || !rmb?.instrument) {
    const missing = [];
    if (!hkd?.instrument) missing.push(hkdTicker);
    if (!rmb?.instrument) missing.push(rmbTicker);
    return { outcome:'one_side_missing', missing };
  }
  if (hkd.instrument === rmb.instrument) return { outcome:'already_merged' };
  if (!hkd.issuer && rmb.issuer) return { outcome:'needs_review', reason:'second_counter_issuer_only' };
  if (hkd.issuer && rmb.issuer && hkd.issuer !== rmb.issuer) return { outcome:'needs_review', reason:'different_issuers' };
  if (identifiers) return { outcome:'needs_review', reason:'instrument_identifiers' };
  if (memberships) return { outcome:'needs_review', reason:'index_memberships' };
  return { outcome:'would_merge', args:{
    p_hkd_ticker:hkdTicker, p_rmb_ticker:rmbTicker, p_hkd_listing:hkd.listing, p_rmb_listing:rmb.listing,
    p_hkd_instrument:hkd.instrument, p_former:rmb.instrument,
  } };
}

export function planDualCounters(input: Awaited<ReturnType<typeof loadDualCounterInputs>>) {
  const report = createReport(['merged','would_merge','already_merged','one_side_missing','needs_review',
    'out_of_scope','issues','other_currency_refs','trading_currency_mismatch','deferred','errors']);
  for (const issue of input.issues) record(report, 'issues', issue);
  for (const ref of input.otherCurrencyRefs) record(report, 'other_currency_refs', ref);
  const trading_currency_mismatch = [];
  for (const { pair, rmb } of input.entries) {
    if (equity(pair) && rmb && rmb.currency !== 'CNY') {
      const warning = { ticker:pair.rmbCode + '.HK', currency:rmb.currency };
      trading_currency_mismatch.push(warning);
      record(report, 'trading_currency_mismatch', warning);
    }
  }
  return {
    report: { ...report, sha256:input.sha256, issues:input.issues, trading_currency_mismatch },
    candidates: input.entries.map(entry => ({ pair:entry.pair, ...classify(entry) })),
  };
}

export async function applyDualCounters(client: TableClient, plan: ReturnType<typeof planDualCounters>,
  opts: ApplyOptions = {}) {
  const start = performance.now();
  const report = { ...structuredClone(plan.report), mode:opts.apply ? 'apply' : 'dry-run', writes:0 };
  const limit = opts.limit ?? plan.candidates.length;
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('invalid limit');
  const pairs = [];
  let attempted = 0;
  for (const [, { pair, args, missing, outcome, reason }] of candidateEntries(plan.candidates, opts)) {
    const result = { ...pair, outcome, reason, missing, former_instrument_id:args?.p_former };
    if (args) {
      if (attempted++ >= limit) result.outcome = 'deferred';
      else if (opts.apply) {
        try {
          const status = await callRpc(client, 'merge_dual_counter', args);
          if (typeof status !== 'string') throw new Error('unexpected merge result');
          result.reason = status;
          if (status === 'cleaned_former' || status === 'replay_noop') {
            if (status === 'cleaned_former') report.writes++;
            result.outcome = 'already_merged';
          } else if (status === 'merged' || status === 'retained_former') {
            report.writes += status === 'merged' ? 2 : 1;
            result.outcome = 'merged';
          } else result.outcome = 'needs_review';
        } catch (error) {
          if (!(error instanceof TableError)) throw error;
          result.outcome = 'errors';
          result.reason = error.code ?? 'merge_failed';
        }
      }
    }
    record(report, result.outcome, result);
    pairs.push(result);
  }
  return { ...report, pairs, elapsed_ms: Math.round(performance.now() - start) };
}
