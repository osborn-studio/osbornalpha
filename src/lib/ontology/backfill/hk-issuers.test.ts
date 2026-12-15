import { expect, it } from 'vitest';
import { memoryTableClient } from '../../db/memory-table-client';
import { TableError, type TableClient } from '../../db/table-client';
import { NAMES_VERSION } from '../../entities/identifiers/names';
import { applyHkIssuers, loadHkIssuerInputs, planHkIssuers } from './hk-issuers';

const asOf = '2026-12-01';
const first = '07811.HK';
const second = '07814.HK';
const counter = '87811.HK';
const source = 'ontology_backfill_hk';
const issuer = { issuer_id: 'fixture', status: 'active', canonical_name_en: 'Fixture Holdings',
  hkex_stock_code_primary: '07811', provenance: { backfill: 'B6' } };
const link = { issuer_id: issuer.issuer_id, ticker: first, share_class: 'common', valid_from: asOf, valid_to: null };
const stock = (ticker: string, name_en: string | null = 'Fixture Ltd') => ({
  ticker, symbol: ticker.slice(0,5), listing_id: ticker, market: 'HK', asset_type: 'stock',
  list_status: 'listed', name: null, name_en, list_date: null,
});
async function fixture(...stocks: Record<string, unknown>[]) {
  const db = memoryTableClient({ issuers: ['issuer_id'], stocks_universe: ['ticker'] });
  for (const s of stocks) await db.insert('stocks_universe', s);
  return db;
}
const plan = async (db: TableClient) => planHkIssuers(await loadHkIssuerInputs(db), asOf);
const run = async (db: TableClient, limit?: number) => applyHkIssuers(db, await plan(db), { apply: true, limit });
const fail = async (): Promise<never> => { throw new Error('unexpected write'); };
const readOnly = (db: TableClient) => ({ ...db, insert: fail, update: fail, upsert: fail, rpc: fail });

it('orders candidates and resolves a planned name match only after creation', async () => {
  const db = await fixture(stock(second, 'FIXTURE - H SHS'), { ...stock(first, 'Fixture Holdings'),
    name: '示例控股', list_date: '2020-01-01' });
  const client = readOnly(db);
  const p = await plan(client);
  const dry = await applyHkIssuers(client, p);
  expect(dry).toMatchObject({ mode: 'dry-run', writes: 0, counts: { create_issuer: 1, claim_name_match: 1 },
    samples: { claim_name_match: [{ ticker: second, issuer_id: 'planned', matched_on: 'name_en' }] } });
  const result = await applyHkIssuers(db, p, { apply: true });
  expect(result).toMatchObject({ writes: 3, elapsed_ms: expect.any(Number) });
  const [{ issuer_id }] = db.rows('issuers');
  expect(db.rows('issuers')).toMatchObject([{ canonical_name_zh: '示例控股', canonical_name_en: 'Fixture Holdings',
    hkex_stock_code_primary: '07811', country_code: null, provenance: {
      backfill: 'B6', source: 'stocks_universe', names_version: NAMES_VERSION } }]);
  expect(db.rows('issuer_securities')).toMatchObject([{ ticker: first, issuer_id, source, share_class: 'common',
    valid_from: '2020-01-01', valid_from_method: 'listing_date', is_primary: true }]);
  expect(db.rows('issuer_identifier_claims')).toMatchObject([{ issuer_id, value: second, source, status: 'pending',
    op: 'attach_security', id_type: 'ticker', detail: { evidence_kind: 'name_match', target: { issuer_id },
      evidence: { source, as_of: asOf }, params: { ticker: second, source, share_class: 'common',
        valid_from: asOf, valid_from_method: 'first_observed' } } }]);
  expect(await run(client)).toMatchObject({ counts: { already_done: 1 }, writes: 0 });
});

it('prioritizes the sibling over names and uses H only with an open A link', async () => {
  const db = await fixture(stock(first), stock(counter));
  await db.insert('issuers', issuer);
  await db.insert('issuer_securities', link);
  await db.insert('issuer_securities', { ...link, ticker: '781011.SH', share_class: 'A' });
  for (const id of [first, counter]) await db.insert('listings', { id, instrument_id: 'shared' });
  expect((await run(db)).counts.attach_sibling).toBe(1);
  expect(db.rows('issuer_securities').at(-1)).toMatchObject({ issuer_id: issuer.issuer_id, ticker: counter,
    share_class: 'H', is_primary: false, valid_from: asOf, valid_from_method: 'first_observed' });
});

it('requires no historical links for orphan reuse and matches across languages', async () => {
  const db = await fixture({ ...stock(first, null), name: 'Fixture Group' });
  await db.insert('issuers', issuer);
  await db.insert('issuer_securities', { ...link, ticker: '781012.SH', share_class: 'A', valid_from: '2020-01-01', valid_to: asOf });
  expect((await run(db)).counts.claim_name_match).toBe(1);
  expect(db.rows('issuer_identifier_claims')[0].detail).toMatchObject({ params: { share_class: 'common' } });
});

it('skips ambiguous and missing names, pending stocks, other markets and non-stocks', async () => {
  const db = await fixture(stock(first), { ...stock(second, null), full_name: '  ' },
    { ...stock('07812.HK'), list_status: 'pending' }, { ...stock('07813.HK'), asset_type: 'fund' },
    { ...stock('781011.SH'), market: 'A' });
  for (const issuer_id of ['one','two']) await db.insert('issuers', { ...issuer, issuer_id, provenance: {} });
  expect(await run(readOnly(db))).toMatchObject({ writes: 0, counts: { ambiguous_name: 1, no_name: 1 } });
});

it('limits outstanding actions without starving later tickers behind pending claims', async () => {
  const db = await fixture(stock(second, 'Another Fixture'), stock(first));
  await db.insert('issuers', { ...issuer, provenance: {} });
  expect(await run(db, 0)).toMatchObject({ writes: 0, counts: { deferred: 2 } });
  expect(await run(db, 1)).toMatchObject({ writes: 1, counts: { claim_name_match: 1, deferred: 1 } });
  expect(await run(db, 1)).toMatchObject({ writes: 2, counts: { already_done: 1, create_issuer: 1 } });
});

it('counts partial writes, isolates errors and recovers a B6 orphan before matching names', async () => {
  const db = await fixture(stock(first), stock(second, 'Other Fixture'));
  const result = await run({ ...db, async insert(table, row) {
    if (table === 'issuer_securities' && row.ticker === first) throw new TableError('insert', table, 'fixture', '23514');
    return db.insert(table, row);
  } });
  expect(result).toMatchObject({ writes: 3, counts: { errors: 1, create_issuer: 1 },
    samples: { errors: [{ ticker: first, code: '23514' }] } });
  expect(await run(db)).toMatchObject({ writes: 1, counts: { reuse_orphan: 1 } });
  expect(db.rows('issuers')).toHaveLength(2);
  expect(db.rows('issuer_securities').at(-1)).toMatchObject({ issuer_id: db.rows('issuers')[0].issuer_id, is_primary: true });
});

it.each([['fixture','already_done'], ['other','attach_conflict']])('classifies raced owner %s', async (issuer_id, outcome) => {
  const db = await fixture(stock(first));
  await db.insert('issuers', issuer);
  const p = await plan(db);
  await db.insert('issuer_securities', { ...link, issuer_id });
  expect(await applyHkIssuers(readOnly(db), p, { apply: true })).toMatchObject({ writes: 0, counts: { [outcome]: 1 } });
});

it('never files a claim against a failed insert and continues with independent candidates', async () => {
  const db = await fixture(stock(first), stock('07812.HK'), stock(second, 'Other Fixture'));
  const result = await run({ ...db, async insert(table, row) {
    if (table === 'issuers' && row.hkex_stock_code_primary === '07811') {
      throw new TableError('insert', table, 'fixture', '42501');
    }
    return db.insert(table, row);
  } });
  expect(result).toMatchObject({ writes: 2, counts: { errors: 2, create_issuer: 1 },
    samples: { errors: [{ ticker: first, code: '42501' }, { ticker: '07812.HK', code: 'issuer_creation_failed' }] } });
  expect(db.rows('issuer_identifier_claims')).toEqual([]);
  expect(db.rows('issuer_securities')).toMatchObject([{ ticker: second }]);
});

async function counters(shared = true) {
  const db = await fixture(stock(counter, 'Fixture-R'), stock(first));
  for (const id of [counter, first]) await db.insert('listings', { id, instrument_id: shared ? 'shared' : id });
  return db;
}

it('keeps a suffixed counter waiting across a pending lead claim and replay', async () => {
  const db = await counters();
  await db.insert('issuers', { ...issuer, provenance: {} });
  expect(await run(db)).toMatchObject({ writes: 1, counts: { claim_name_match: 1, waiting_for_lead: 1 } });
  expect(await run(readOnly(db))).toMatchObject({ writes: 0, counts: { waiting_for_lead: 1 } });
  expect(db.rows('issuers')).toHaveLength(1);
  expect(db.rows('issuer_securities')).toEqual([]);
  expect(db.rows('issuer_identifier_claims')).toMatchObject([{ value: first }]);
});

it('attaches both counters in order on first apply only', async () => {
  const db = await counters();
  expect(await run(db)).toMatchObject({ writes: 3, counts: { create_issuer: 1, attach_sibling: 1 } });
  const [{ issuer_id }] = db.rows('issuers');
  expect(db.rows('issuer_securities')).toMatchObject([{ ticker: first, issuer_id }, { ticker: counter, issuer_id }]);
  expect((await run(readOnly(db))).writes).toBe(0);
});

it('does not propagate a planned owner if lead attachment fails', async () => {
  const db = await counters();
  const result = await run({ ...db, async insert(table, row) {
    if (row.ticker === first) throw new TableError('insert', table, 'fixture', '23514');
    return db.insert(table, row);
  } });
  expect(result).toMatchObject({ writes: 1, counts: { errors: 1, waiting_for_lead: 1 } });
  expect(await run(db)).toMatchObject({ writes: 2, counts: { reuse_orphan: 1, attach_sibling: 1 } });
});

it('never uses the non-lead link to resolve the lead', async () => {
  const db = await counters();
  await db.insert('issuers', { ...issuer, provenance: {} });
  await db.insert('issuer_securities', { ...link, ticker: counter });
  expect(await run(db)).toMatchObject({ counts: { claim_name_match: 1, attach_sibling: 0 } });
});

it('prefers an in-market listing even when the delisted ticker sorts first', async () => {
  const db = await counters();
  await db.update('listings', { id: first }, { status: 'delisted' });
  expect(await run(db)).toMatchObject({ counts: { create_issuer: 1, attach_sibling: 1 } });
  expect(db.rows('issuers')).toMatchObject([{ hkex_stock_code_primary: '87811' }]);
});

it('directs operators to merge an unmerged twin before attaching it', async () => {
  const db = await counters(false);
  await db.insert('issuer_securities', link);
  expect(await run(readOnly(db))).toMatchObject({ writes: 0, counts: { unmerged_second_counter: 1 },
    samples: { unmerged_second_counter: [{ ticker: counter, hint: expect.stringContaining('dual-counter') }] } });
});

it('keeps unrelated candidates in ticker order across listing statuses', async () => {
  const db = await fixture(stock(second, 'Unrelated'), stock(first));
  await db.insert('listings', { id: first, instrument_id: 'solo', status: 'delisted' });
  expect((await plan(db)).candidates.map(c => c.stock.ticker)).toEqual([first, second]);
});

it('files only a claim when the legal name matches an existing issuer', async () => {
  const db = await fixture({ ...stock(first, 'Other'), name: '简称', full_name: '示例实业有限公司' });
  await db.insert('issuers', { ...issuer, provenance: {}, canonical_name_zh: '示例实业股份有限公司' });
  expect(await run(db)).toMatchObject({ writes: 1, samples: {
    claim_name_match: [{ ticker: first, matched_on: 'full_name' }],
  } });
  expect(db.rows('issuers')).toHaveLength(1);
  expect(db.rows('issuer_securities')).toEqual([]);
  expect(db.rows('issuer_identifier_claims')).toMatchObject([{ issuer_id: issuer.issuer_id,
    detail: { evidence: { matched_on: 'full_name' } } }]);
});

it('uses the legal name for creation and matches a full-name-only row in the same run', async () => {
  const full_name = '示例实业股份有限公司';
  const db = await fixture({ ...stock(first), name: '简称', full_name }, { ...stock(second, null), full_name });
  const p = await plan(db);
  for (const apply of [false, true]) {
    expect(await applyHkIssuers(db, p, { apply })).toMatchObject({
      counts: { create_issuer: 1, no_name: 0 }, samples: { claim_name_match: [{ ticker: second, matched_on: 'full_name' }] },
    });
  }
  expect(db.rows('issuers')).toMatchObject([{ canonical_name_zh: full_name, canonical_name_en: 'Fixture Ltd',
    provenance: { backfill: 'B6', short_name: '简称', created_without_hard_identifier: true } }]);
  expect(db.rows('issuer_identifier_claims')).toMatchObject([{ issuer_id: db.rows('issuers')[0].issuer_id, value: second }]);
});

it('checks all fields for conflicting owners even after a short name match', async () => {
  const db = await fixture({ ...stock(first, null), name: 'Fixture', full_name: 'Other Ltd' });
  await db.insert('issuers', { ...issuer, provenance: {} });
  await db.insert('issuers', { ...issuer, issuer_id: 'other', canonical_name_en: 'Other', provenance: {} });
  expect(await run(readOnly(db))).toMatchObject({ writes: 0, samples: {
    ambiguous_name: [{ ticker: first, matches: [
      { issuer_id: 'fixture', matched_on: 'name' }, { issuer_id: 'other', matched_on: 'full_name' },
    ] }],
  } });
});
