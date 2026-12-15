import { randomUUID } from 'node:crypto';
import { selectAll, TableError, type TableClient } from '../../db/table-client';
import { buildClaimDetail, claimEvidence, fileClaim } from '../../entities/claims';
import { NAMES_VERSION, normalizeCompanyName } from '../../entities/identifiers/names';
import { normalizeIdentifiers } from '../../entities/issuers';
import { sanitizeProvenance } from '../../entities/provenance';
import { attachSecurity } from '../../entities/securities';
import type { Issuer } from '../../entities/types';
import { candidateEntries, createReport, record, type ApplyOptions } from './report';

const source = 'ontology_backfill_hk';
type Stock = {
  ticker: string; symbol: string; market: string; asset_type: string; list_status: string;
  listing_id: string | null; list_date: string | null; name: string | null; full_name: string | null; name_en: string | null;
};
type Link = { ticker: string; issuer_id: string; share_class: string };

export async function loadHkIssuerInputs(client: TableClient) {
  const stocks = await selectAll(client, 'stocks_universe', {}, 'ticker') as Stock[];
  const listings = await selectAll(client, 'listings', {}, 'id') as { id: string; instrument_id: string; status: string | null }[];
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

type Inputs = Awaited<ReturnType<typeof loadHkIssuerInputs>>;

const compareTickers = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

// Match public.instrument_lead_listing: non-delisted listings first, then ticker COLLATE "C".
export function instrumentLeadListings({ stocks, listings }: Pick<Inputs, 'stocks' | 'listings'>) {
  const byId = new Map(listings.map(l => [l.id, l]));
  const leads = new Map<string, Stock>();
  for (const stock of stocks) {
    const listing = stock.listing_id && byId.get(stock.listing_id);
    if (!listing) continue;
    const current = leads.get(listing.instrument_id);
    const priority = Number(listing.status === 'delisted') - Number(byId.get(current?.listing_id ?? '')?.status === 'delisted');
    if (!current || priority < 0 || (priority === 0 && compareTickers(stock.ticker, current.ticker) < 0)) {
      leads.set(listing.instrument_id, stock);
    }
  }
  return leads;
}

const nameFields = ['name', 'full_name', 'name_en'] as const;
type NameField = typeof nameFields[number];
const canonicalZh = (stock: Stock) => stock.full_name?.trim() || stock.name;

type Owner = { issuer_id: string; primary?: string | null; plannedFor?: string };
type Candidate = {
  action: 'attach_sibling' | 'reuse_orphan' | 'claim_name_match' | 'create_issuer';
  stock: Stock; owner: Owner; matched_on?: NameField; requiresLead?: string; share_class: 'H' | 'common';
};

export function planHkIssuers(input: Inputs, asOf: string) {
  const report = createReport(['attach_sibling', 'waiting_for_lead', 'unmerged_second_counter', 'reuse_orphan', 'claim_name_match', 'create_issuer',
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
  const leads = instrumentLeadListings(input);
  // A delisted sibling can sort before its active lead. Process it immediately after that lead.
  const ordered = input.stocks.map(stock => {
    const instrument = stock.listing_id && instruments.get(stock.listing_id);
    const lead = instrument ? leads.get(instrument) : undefined;
    const afterLead = lead && compareTickers(stock.ticker, lead.ticker) < 0;
    return { stock, instrument, lead, sortKey: afterLead ? lead.ticker : stock.ticker };
  }).sort((a, b) => compareTickers(a.sortKey, b.sortKey)
    || Number(a.stock !== a.lead) - Number(b.stock !== b.lead)
    || compareTickers(a.stock.ticker, b.stock.ticker));
  const byTicker = new Map(input.stocks.map(s => [s.ticker, s]));
  const plannedLinks = new Map<string, Owner>();

  for (const { stock, instrument, lead } of ordered) {
    const { ticker, symbol, listing_id, name_en } = stock;
    if (stock.market !== 'HK' || stock.asset_type !== 'stock' || stock.list_status === 'pending' || open.has(ticker)) continue;
    // RMB counter code = 8 + the last four digits of the HKD code. GEM codes start with 0, so cannot collide.
    const twin = /^8\d{4}$/.test(symbol) ? byTicker.get('0' + symbol.slice(1) + '.HK') : undefined;
    if (twin && (!instrument || instruments.get(twin.listing_id ?? '') !== instrument)) {
      record(report, 'unmerged_second_counter', { ticker, twin: twin.ticker, hint: 'Run the dual-counter backfill first' });
      continue;
    }
    if (lead && lead.listing_id !== listing_id) {
      const leadTicker = lead.ticker;
      const issuer_id = open.get(leadTicker);
      const owner = issuer_id ? owners.get(issuer_id) ?? { issuer_id } : plannedLinks.get(leadTicker);
      if (!owner) {
        record(report, 'waiting_for_lead', { ticker, lead: leadTicker });
        continue;
      }
      candidates.push({ stock, owner, action: 'attach_sibling', requiresLead: issuer_id ? undefined : leadTicker,
        share_class: hasA.has(owner.issuer_id) ? 'H' : 'common' });
      continue;
    }
    if (nameFields.every(field => !stock[field]?.trim())) {
      record(report, 'no_name', { ticker });
      continue;
    }
    let matched_on: NameField | undefined;
    let owner = orphans.get(symbol);
    let action: Candidate['action'] = 'reuse_orphan';
    if (!owner) {
      // Keep the first matching field per issuer, but check all fields for ambiguity.
      const matches = new Map<Owner, NameField>();
      for (const field of nameFields) {
        for (const match of names.get(normalizeCompanyName(stock[field] ?? '')) ?? []) {
          if (!matches.has(match)) matches.set(match, field);
        }
      }
      if (matches.size > 1) {
        record(report, 'ambiguous_name', { ticker, matches: [...matches].map(([candidate, matched_on]) =>
          ({ issuer_id: candidate.issuer_id, planned_for: candidate.plannedFor, matched_on })) });
        continue;
      }
      const [match] = matches.keys();
      if (match) {
        matched_on = matches.get(match);
        if (pending.has(match.issuer_id + '|' + ticker)) {
          record(report, 'already_done', { ticker, issuer_id: match.issuer_id, matched_on });
          continue;
        }
        owner = match;
        action = 'claim_name_match';
      } else {
        owner = { issuer_id: 'planned', primary: symbol, plannedFor: ticker };
        index(owner, canonicalZh(stock), name_en);
        action = 'create_issuer';
      }
    }
    if (action !== 'claim_name_match') plannedLinks.set(ticker, owner);
    candidates.push({ stock, owner, action, matched_on, share_class: hasA.has(owner.issuer_id) ? 'H' : 'common' });
  }
  return { candidates, report: { ...report, asOf } };
}

// upsertIssuerByIdentifiers rejects inputs without LEI, CIK or USCI (no_hard_identifier).
// B6 has none of those. Keep this insert limited to normalized names, code and fixed provenance.
async function insertHkIssuer(client: TableClient, stock: Stock) {
  const fields = normalizeIdentifiers<Issuer>({
    issuer_id: randomUUID(), status: 'active', country_code: null,
    canonical_name_zh: canonicalZh(stock), canonical_name_en: stock.name_en, hkex_stock_code_primary: stock.symbol,
  });
  if (!fields.canonical_name_zh && !fields.canonical_name_en) throw new Error('name_required');
  const provenance = sanitizeProvenance({ backfill: 'B6', source: 'stocks_universe', names_version: NAMES_VERSION,
    short_name: stock.name?.trim() || undefined, created_without_hard_identifier: true },
    ['backfill', 'source', 'names_version', 'short_name', 'created_without_hard_identifier']);
  await client.insert('issuers', { ...fields, provenance });
  return fields.issuer_id;
}

export async function applyHkIssuers(client: TableClient, plan: ReturnType<typeof planHkIssuers>,
  opts: ApplyOptions = {}) {
  const start = performance.now();
  const report = { ...structuredClone(plan.report), mode: opts.apply ? 'apply' : 'dry-run', writes: 0 };
  const limit = opts.limit ?? plan.candidates.length;
  if (!Number.isSafeInteger(limit) || limit < 0) throw new Error('invalid limit');
  const created = new Map<string, string>();
  const attached = new Set<string>();
  for (const [index, { stock, action, owner, matched_on, share_class, requiresLead }] of candidateEntries(plan.candidates, opts)) {
    const { ticker, name, full_name, name_en, list_date, symbol } = stock;
    if (index >= limit) {
      record(report, 'deferred', { ticker });
      continue;
    }
    if (!opts.apply) {
      record(report, action, { ticker, issuer_id: owner.issuer_id, matched_on });
      continue;
    }
    if (requiresLead && !attached.has(requiresLead)) {
      record(report, 'waiting_for_lead', { ticker, lead: requiresLead });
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
      const sample = { ticker, issuer_id, matched_on };
      if (action === 'claim_name_match') {
        // claim/1 attach_security targets the issuer. The proposed window belongs in params.
        const evidence = { ...claimEvidence({ source, asOf: plan.report.asOf, locator: 'stocks_universe:' + ticker,
          record: { ticker, name, full_name, name_en, list_date, matched_on, names_version: NAMES_VERSION } }), matched_on };
        const inserted = await fileClaim(client, { issuer_id, id_type: 'ticker', value: ticker, source,
          op: 'attach_security', detail: buildClaimDetail({ target: { issuer_id }, params, evidence_kind: 'name_match', evidence }) });
        if (inserted) report.writes++;
        record(report, inserted ? action : 'already_done', sample);
      } else {
        const result = await attachSecurity(client, { ...params, issuer_id, is_primary: symbol === owner.primary });
        if (result !== 'conflict') attached.add(ticker);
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
