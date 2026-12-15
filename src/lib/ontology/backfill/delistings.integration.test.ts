import { readFileSync } from 'node:fs';
import type { Pool, PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pgTableClient } from '../../db/pg-table-client';
import { freshMigratedDatabase, type FreshDatabase } from '../../documents/fresh-db';
import { applyDelistings, loadDelistingInputs, planDelistings } from './delistings';

describe.skipIf(!process.env.S4_TEST_STATE)('B3 delisting backfill', () => {
  let database: FreshDatabase;
  let db: PoolClient;
  const batch = '2d58f796-e746-4cca-a918-eab69afa86cd';
  const end = '2015-01-01';
  const code = '781051.SH';
  const rows = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows;
  beforeAll(async () => {
    database = await freshMigratedDatabase(JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8')).adminUrl);
  }, 120_000);
  afterAll(async () => { await database?.drop(); });
  beforeEach(async () => {
    db = await database.pool.connect();
    await db.query('begin');
    await rows("insert into ingest_batches(batch_id,producer,dataset) values($1,'industry-test','industry.test')", [batch]);
  });
  afterEach(async () => {
    try { await db.query('rollback'); } finally { db.release(); }
  });

  async function seed(...codes: string[]) {
    for (const ticker of codes) {
      await rows(`insert into industry_security_delistings(ts_code,delist_date,list_status,observed_at,batch_id,raw_hash)
        values($1,$2,'D','2026-01-01T00:00:00Z',$3,'fixture')`, [ticker, end, batch]);
    }
  }
  const run = async (apply = false, limit?: number) => {
    // pgTableClient uses only query(). Keep all operations on this transaction's connection.
    const client = pgTableClient(db as unknown as Pool);
    return applyDelistings(client, planDelistings(await loadDelistingInputs(client, end)), { apply, limit });
  };
  const resolve = (ticker: string, date: string) =>
    rows("select target_id from resolve_identifier('OSA_TICKER',$1,$2)", [ticker, date]);
  const counts = () => rows(`select (select count(*) from instruments) instruments,
    (select count(*) from listings) listings, (select count(*) from identifiers) identifiers`);

  it('dry runs, writes and resolves closed history as service_role without drift or rerun writes', async () => {
    await seed(code);
    await db.query('set local role service_role');
    const before = await counts();
    expect((await run()).counts.planned).toBe(1);
    expect(await counts()).toEqual(before);
    expect((await run(true)).counts.written).toBe(1);
    const [listing] = await rows(`select l.id,l.status,l.valid_from,l.valid_to::text,l.trading_currency,
      e.mic,e.country,i.instrument_type,i.currency,i.status instrument_status,i.name_en,i.name_zh,i.issuer_id
      from listings l join instruments i on i.id=l.instrument_id join exchanges e on e.id=l.exchange_id
      join identifiers d on d.target_id=l.id where d.scheme='OSA_TICKER' and d.value=$1`, [code]);
    expect(listing).toMatchObject({ status: 'delisted', valid_from: null, valid_to: end, trading_currency: 'CNY',
      mic: 'XSHG', country: 'CN', instrument_type: 'equity', currency: 'CNY', instrument_status: null,
      issuer_id: null, name_en: null, name_zh: null });
    const ids = await rows(`select scheme,value,target_type,valid_from,valid_to::text,valid_from_method,
      valid_to_method,is_primary,source,provenance from identifiers where target_id=$1 order by scheme`, [listing.id]);
    const common = { target_type: 'Listing', valid_from: null, valid_to: end, valid_from_method: null,
      valid_to_method: 'delisting', is_primary: false, source: 'backfill_delisting',
      provenance: { backfill: 'B3', table: 'industry_security_delistings', batch_id: batch,
        raw_hash: 'fixture', observed_at: expect.any(String) } };
    expect(ids).toEqual([{ ...common, scheme: 'EXCH_LOCAL', value: '781051' },
      { ...common, scheme: 'OSA_TICKER', value: code }]);
    expect(await resolve(code, '2014-12-31')).toEqual([{ target_id: listing.id }]);
    expect(await resolve(code, end)).toEqual([]);
    expect(await resolve(code, '2016-01-01')).toEqual([]);
    expect(await rows('select ticker from stocks_universe where ticker=$1', [code])).toEqual([]);
    const after = await counts();
    expect((await run(true)).counts).toMatchObject({ already_done: 1, written: 0 });
    expect(await counts()).toEqual(after);
    expect(await rows('select * from entity_master_drift()')).toEqual([]);
  });

  it('skips overlapping assignments and resolves disjoint reuse on projected listings', async () => {
    const later = '781052.SH';
    await seed(code, later);
    // Exact universe tickers always take precedence. Give each projected listing a second,
    // historical ticker to exercise reuse without making it the universe primary key.
    await rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type,currency,list_date) values
      ('781053.SH','Fixture','A','SSE','stock','CNY','2014-01-01'),
      ('781054.SH','Fixture','A','SSE','stock','CNY','2016-01-01')`);
    await rows(`insert into identifiers(scheme,value,target_type,target_id,valid_from,valid_to)
      select 'OSA_TICKER',case ticker when '781053.SH' then $1 else $2 end,'Listing',listing_id,list_date,'2020-01-01'
      from stocks_universe where ticker in ('781053.SH','781054.SH')`, [code, later]);
    const current = await rows("select listing_id target_id from stocks_universe where ticker='781054.SH'");
    const result = await run(true);
    expect(result.counts).toMatchObject({ code_reused_overlap: 1, written: 1 });
    expect(result.samples.code_reused_overlap[0]).toMatchObject({ ts_code: code });
    expect(await resolve(code, '2013-01-01')).toEqual([]);
    const historical = await resolve(later, '2014-12-31');
    expect(historical).toHaveLength(1);
    expect(historical).not.toEqual(current);
    expect(await resolve(later, '2016-01-01')).toEqual(current);
    expect(await rows('select * from entity_master_drift()')).toEqual([]);
  });

  it('limits only outstanding work and leaves stale universe statuses unchanged', async () => {
    await seed(code, '381051.SZ', '781055.SH');
    await rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type,currency,list_date,delist_date,list_status)
      values('781055.SH','Fixture','A','SSE','stock','CNY','2010-01-01','2014-12-31','listed')`);
    const first = await run(true, 1);
    expect(first.counts).toMatchObject({ written: 1, deferred: 1, in_universe: 1, delist_date_conflict: 1 });
    expect(first.listed_past_delist_date).toContainEqual({ ticker: '781055.SH', market: 'A',
      asset_type: 'stock', delist_date: '2014-12-31' });
    expect(await resolve('381051.SZ', '2014-01-01')).toHaveLength(1);
    expect(await resolve(code, '2014-01-01')).toEqual([]);
    expect((await run(true, 1)).counts).toMatchObject({ written: 1, already_done: 1 });
    expect(await resolve(code, '2014-01-01')).toHaveLength(1);
    expect(await rows("select list_status from stocks_universe where ticker='781055.SH'")).toEqual([{ list_status: 'listed' }]);
  });
});
