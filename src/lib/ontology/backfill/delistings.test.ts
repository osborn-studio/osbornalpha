import { expect, it } from 'vitest';
import { memoryTableClient } from '../../db/memory-table-client';
import { TableError, type TableClient } from '../../db/table-client';
import { applyDelistings, loadDelistingInputs, planDelistings } from './delistings';

const code = '781001.SH';
const end = '2015-01-01';
const evidence = { raw_hash: 'fixture', batch_id: 'fixture', observed_at: '2026-01-01T00:00:00Z' };
async function fixture(...codes: string[]) {
  const db = memoryTableClient({ instruments: ['id'], listings: ['id'], identifiers: ['id'] });
  await db.insert('identifier_schemes', { code: 'OSA_TICKER', pattern: '^(?!781099)[0-9]{6}[.][A-Z]{2}$' });
  for (const mic of ['XSHG','XSHE','BJSE']) await db.insert('exchanges', { id: mic, mic, country: 'CN' });
  for (const ts_code of codes) await db.insert('industry_security_delistings', { ts_code, delist_date: end, ...evidence });
  return db;
}
const plan = async (db: TableClient) => planDelistings(await loadDelistingInputs(db, end));
const fail = async (): Promise<never> => { throw new Error('unexpected write'); };
const readOnly = (db: TableClient) => ({ ...db, insert: fail, update: fail, delete: fail, upsert: fail, rpc: fail });

it('defaults to read-only, validates stored pattern and venue, reconciles all markets independently', async () => {
  const db = await fixture(code, '781099.SH', '781002.HK', '381001.SZ');
  await db.insert('stocks_universe', { ticker: code, delist_date: null });
  const stale = { ticker: '781003.SH', delist_date: end, market: 'A', asset_type: 'stock' };
  await db.insert('stocks_universe', { ...stale, list_status: 'listed' });
  await db.insert('stocks_universe', { ...stale, ticker: '781004.SH', list_status: 'listed', delist_date: '2015-01-02' });
  const client = readOnly(db);
  const report = await applyDelistings(client, await plan(client));
  expect(report.counts).toMatchObject({ planned: 1, invalid_code: 2, in_universe: 1, delist_date_conflict: 1 });
  expect(report.listed_past_delist_date).toEqual([stale]);
});

it('orders batches, skips completed rows for limit and performs no writes on rerun', async () => {
  const db = await fixture(code, '381001.SZ', '781002.BJ');
  for (const exchange_id of ['XSHE','XSHG','BJSE']) {
    const result = await applyDelistings(db, await plan(db), { apply: true, limit: 1 });
    expect(result.counts.written).toBe(1);
    expect(db.rows('listings').at(-1)).toMatchObject({ exchange_id, valid_from: null, valid_to: end });
  }
  expect(db.rows('identifiers')).toHaveLength(6);
  expect(db.rows('identifiers')[0]).toMatchObject({ valid_from_method: null, valid_to_method: 'delisting',
    provenance: { ...evidence, backfill: 'B3', table: 'industry_security_delistings' } });
  expect((await applyDelistings(readOnly(db), await plan(db), { apply: true })).counts.already_done).toBe(3);
});

it('reports both overlapping windows and accepts an adjacent start', async () => {
  const db = await fixture(code, '781002.SH');
  for (const [value, valid_from] of [[code, null], ['781002.SH', end]]) {
    await db.insert('identifiers', { id: value, scheme: 'OSA_TICKER', value, target_id: 'other', valid_from, valid_to: null });
  }
  const result = await applyDelistings(db, await plan(db), { apply: true });
  expect(result.samples.code_reused_overlap).toEqual([expect.objectContaining({
    ts_code: code, candidate: { valid_from: null, valid_to: end }, existing: { valid_from: null, valid_to: null },
  })]);
  expect(db.rows('instruments')).toHaveLength(1);
});

it.each(['OSA_TICKER','EXCH_LOCAL'])('handles exclusion races on %s', async scheme => {
  const db = await fixture(code);
  const removed: string[] = [];
  const result = await applyDelistings({ ...db, async insert(table, row) {
    if (row.scheme === scheme) {
      await db.insert(table, { ...row, id: 'winner', target_id: 'other' });
      throw new TableError('insert', table, 'collision', '23P01');
    }
    return db.insert(table, row);
  }, async delete(table, id) {
    expect(db.rows(table)[0].id).toBe(id);
    removed.push(table);
  } }, await plan(db), { apply: true });
  const ticker = scheme === 'OSA_TICKER';
  expect(removed).toEqual(ticker ? ['listings','instruments'] : []);
  expect(result.counts[ticker ? 'code_reused_overlap' : 'local_code_conflict']).toBe(1);
  if (!ticker) expect((await applyDelistings(readOnly(db), await plan(db), { apply: true })).counts.already_done).toBe(1);
});

it('resumes after interruption before the local assignment', async () => {
  const db = await fixture(code);
  await expect(applyDelistings({ ...db, insert: (t,r) => r.scheme === 'EXCH_LOCAL' ? fail() : db.insert(t,r) },
    await plan(db), { apply: true })).rejects.toThrow('unexpected write');
  await applyDelistings(db, await plan(db), { apply: true });
  expect(db.rows('identifiers')).toHaveLength(2);
  expect(db.rows('listings')).toHaveLength(1);
});
