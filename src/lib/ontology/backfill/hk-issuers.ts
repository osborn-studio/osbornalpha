import { randomUUID } from 'node:crypto';
import { selectAll, TableError, type TableClient } from '../../db/table-client';
import { buildClaimDetail, claimEvidence, fileClaim } from '../../entities/claims';
import { NAMES_VERSION, normalizeCompanyName } from '../../entities/identifiers/names';
import { normalizeIdentifiers } from '../../entities/issuers';
import { sanitizeProvenance } from '../../entities/provenance';
import { attachSecurity } from '../../entities/securities';
import type { Issuer } from '../../entities/types';
import { createReport, record } from './report';

const source = 'ontology_backfill_hk';
type Stock = {
  ticker: string; symbol: string; market: string; asset_type: string; list_status: string;
  listing_id: string | null; list_date: string | null; name: string | null; name_en: string | null;
};
type Link = { ticker: string; issuer_id: string; share_class: string };

export async function loadHkIssuerInputs(client: TableClient) {
  const stocks = await selectAll(client, 'stocks_universe', {}, 'ticker') as Stock[];
  const listings = await selectAll(client, 'listings', {}, 'id') as { id: string; instrument_id: string }[];
  const issuers = await selectAll(client, 'issuers', { status: 'active' }, 'issuer_id') as unknown as Issuer[];
  // Only open links have a unique ticker for stable paging. Check history just for possible orphans.
  const links = await selectAll(client, 'issuer_securities', { valid_to: null }, 'ticker') as Link[];
  const linked = new Set(links.map(l => l.issuer_id));
  for (const i of issuers) {
    if (i.provenance?.backfill === 'B6' && i.hkex_stock_code_primary && !linked.has(i.issuer_id)
      && await client.count('issuer_securities', { issuer_id: i.issuer_id })) linked.add(i.issuer_id);
  }
  const claims = await selectAll(client, 'issuer_identifier_claims',
    { status: 'pending', op: 'attach_security', id_type: 'ticker' }, 'id');
  return { stocks, listings, issuers, links, linked, claims };
}

type Owner = { issuer_id: string; primary?: string | null; plannedFor?: string };
type Candidate = {
  action: 'attach_sibling' | 'reuse_orphan' | 'claim_name_match' | 'create_issuer';
  stock: Stock; owner: Owner; share_class: 'H' | 'common';
};

export function planHkIssuers(input: Awaited<ReturnType<typeof loadHkIssuerInputs>>, asOf: string) {
  const report = createReport(['attach_sibling', 'reuse_orphan', 'claim_name_match', 'create_issuer',
    'ambiguous_name', 'no_name', 'already_done', 'attach_conflict', 'errors', 'deferred']);
  const candidates: Candidate[] = [];
  const names = new Map<string, Set<Owner>>();
  function index(owner: Owner, ...values: (string | null | undefined)[]) {
    for (const value of values) {
      const key = normalizeCompanyName(value ?? '');
      if (!key) continue;
      const matches = names.get(key) ?? new Set<Owner>();
      matches.add(owner);
      names.set(key, matches);
    }
  }
  const owners = new Map<string, Owner>();
  const orphans = new Map<string, Owner>();
  for (const i of input.issuers) {
    const owner = { issuer_id: i.issuer_id, primary: i.hkex_stock_code_primary };
    owners.set(i.issuer_id, owner);
    index(owner, i.canonical_name_zh, i.canonical_name_en);
    if (owner.primary && i.provenance?.backfill === 'B6' && !input.linked.has(i.issuer_id)) {
      orphans.set(owner.primary, owner);
    }
  }
  const pending = new Set(input.claims.map(c => c.issuer_id + '|' + c.value));
  const hasA = new Set(input.links.filter(l => l.share_class === 'A').map(l => l.issuer_id));
  const open = new Map(input.links.map(l => [l.ticker, l.issuer_id]));
  const instruments = new Map(input.listings.map(l => [l.id, l.instrument_id]));
  const siblings = new Map<string, Owner>();
  for (const s of input.stocks) {
    const instrument = s.listing_id && instruments.get(s.listing_id);
    const owner = owners.get(open.get(s.ticker) ?? '');
    if (instrument && owner) siblings.set(instrument, owner);
  }

  for (const stock of [...input.stocks].sort((a,b) => a.ticker.localeCompare(b.ticker))) {
    const { ticker, symbol, listing_id, name, name_en } = stock;
    if (stock.market !== 'HK' || stock.asset_type !== 'stock' || stock.list_status === 'pending' || open.has(ticker)) continue;
    if (!name?.trim() && !name_en?.trim()) {
      record(report, 'no_name', { ticker });
      continue;
    }
    const sibling = siblings.get(instruments.get(listing_id ?? '') ?? '');
    let owner = sibling ?? orphans.get(symbol);
    let action: Candidate['action'] = sibling ? 'attach_sibling' : 'reuse_orphan';
    if (!owner) {
      const matches = new Set([name, name_en].flatMap(n => [...(names.get(normalizeCompanyName(n ?? '')) ?? [])]));
      if (matches.size > 1) {
        record(report, 'ambiguous_name', { ticker });
        continue;
      }
      const [match] = matches;
      if (match) {
        if (pending.has(match.issuer_id + '|' + ticker)) {
          record(report, 'already_done', { ticker, issuer_id: match.issuer_id });
          continue;
        }
        owner = match;
        action = 'claim_name_match';
      } else {
        owner = { issuer_id: 'planned', primary: symbol, plannedFor: ticker };
        index(owner, name, name_en);
        action = 'create_issuer';
      }
    }
    candidates.push({ stock, owner, action, share_class: hasA.has(owner.issuer_id) ? 'H' : 'common' });
  }
  return { candidates, report: { ...report, asOf } };
}

// upsertIssuerByIdentifiers rejects inputs without LEI, CIK or USCI (no_hard_identifier).
// B6 has none of those. Keep this insert limited to normalized names, code and fixed provenance.
async function insertHkIssuer(client: TableClient, stock: Stock) {
  const fields = normalizeIdentifiers<Issuer>({
    issuer_id: randomUUID(), status: 'active', country_code: null,
    canonical_name_zh: stock.name, canonical_name_en: stock.name_en, hkex_stock_code_primary: stock.symbol,
  });
  if (!fields.canonical_name_zh && !fields.canonical_name_en) throw new Error('name_required');
  const provenance = sanitizeProvenance({ backfill: 'B6', source: 'stocks_universe', names_version: NAMES_VERSION },
    ['backfill', 'source', 'names_version']);
  await client.insert('issuers', { ...fields, provenance });
  return fields.issuer_id;
}

export async function applyHkIssuers(client: TableClient, plan: ReturnType<typeof planHkIssuers>,
  opts: { apply?: boolean; limit?: number } = {}) {
  const start = performance.now();
  const report = { ...structuredClone(plan.report), mode: opts.apply ? 'apply' : 'dry-run', writes: 0 };
  const limit = opts.limit ?? plan.candidates.length;
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('invalid limit');
  const created = new Map<string, string>();
  for (const [index, { stock, action, owner, share_class }] of plan.candidates.entries()) {
    const { ticker, name, name_en, list_date, symbol } = stock;
    if (index >= limit) {
      record(report, 'deferred', { ticker });
      continue;
    }
    if (!opts.apply) {
      record(report, action, { ticker, issuer_id: owner.issuer_id });
      continue;
    }
    try {
      if (action === 'create_issuer') {
        created.set(ticker, await insertHkIssuer(client, stock));
        report.writes++;
      }
      const issuer_id = owner.plannedFor ? created.get(owner.plannedFor) : owner.issuer_id;
      if (!issuer_id) {
        record(report, 'errors', { ticker, code: 'issuer_creation_failed' });
        continue;
      }
      const params = { ticker, share_class, source, valid_from: list_date ?? plan.report.asOf,
        valid_from_method: list_date ? 'listing_date' as const : 'first_observed' as const };
      const sample = { ticker, issuer_id };
      if (action === 'claim_name_match') {
        // claim/1 attach_security targets the issuer. The proposed window belongs in params.
        const inserted = await fileClaim(client, { issuer_id, id_type: 'ticker', value: ticker, source,
          op: 'attach_security', detail: buildClaimDetail({ target: { issuer_id }, params, evidence_kind: 'name_match',
            evidence: claimEvidence({ source, asOf: plan.report.asOf, locator: 'stocks_universe:' + ticker,
              record: { ticker, name, name_en, list_date, names_version: NAMES_VERSION } }) }) });
        if (inserted) report.writes++;
        record(report, inserted ? action : 'already_done', sample);
      } else {
        const result = await attachSecurity(client, { ...params, issuer_id, is_primary: symbol === owner.primary });
        if (result === 'inserted') report.writes++;
        record(report, result === 'inserted' ? action : result === 'duplicate' ? 'already_done' : 'attach_conflict', sample);
      }
    } catch (error) {
      if (!(error instanceof TableError)) throw error;
      record(report, 'errors', { ticker, code: error.code });
    }
  }
  return { ...report, elapsed_ms: Math.round(performance.now() - start) };
}
