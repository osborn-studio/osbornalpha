import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { checkEntityFunctionAccess, hostedFunctionGrants, schemaFile } from '../../../scripts/ci/entity-master';
import { migrationInventory } from '../../../scripts/ci/research-checks';
import { freshMigratedDatabase, replayFiles, type FreshDatabase } from '../documents/fresh-db';
import { resolveIdentifier, listingForTicker, tickerForListing } from './resolve';
import { memoryTableClient } from '../db/memory-table-client';

describe.skipIf(!process.env.S4_TEST_STATE)('entity master resolution', () => {
  let database: FreshDatabase;
  let db: PoolClient;
  beforeAll(async () => {
    database = await freshMigratedDatabase(JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8')).adminUrl, schemaFile);
    await database.pool.query(hostedFunctionGrants);
    await replayFiles(database.pool, migrationInventory()
      .filter(m => m.file >= schemaFile).map(m => 'supabase/migrations/' + m.file));
  }, 120_000);
  afterAll(async () => { await database?.drop(); });
  beforeEach(async () => {
    db = await database.pool.connect();
    await db.query('begin');
  });
  afterEach(async () => {
    try { await db.query('rollback'); } finally { db.release(); }
  });

  // The generic pg test adapter selects a scalar. Match PostgREST's array
  // response for the table-valued function on this transaction's connection.
  const client = memoryTableClient();
  client.rpc = async (fn, args) => {
    const date = args.p_as_of === undefined ? [] : [args.p_as_of];
    if (fn === 'resolve_identifier') {
      return (await db.query(`select * from resolve_identifier($1,$2${date.length ? ',$3' : ''})`,
        [args.p_scheme, args.p_value, ...date])).rows;
    }
    expect(fn).toBe('ticker_for_listing');
    return (await db.query(`select ticker_for_listing($1${date.length ? ',$2' : ''}) as value`,
      [args.p_listing_id, ...date])).rows[0].value;
  };
  const stock = async () => {
    await db.query("insert into stocks_universe(ticker,name,market,exchange,asset_type) values('600519.SH','Fixture','A','SSE','stock')");
    return current();
  };
  const current = async () => (await db.query("select listing_id from stocks_universe where ticker='600519.SH'")).rows[0].listing_id as string;
  const find = (day?: string) => listingForTicker(client, '600519.SH', day);

  const attach = async (day: string) => {
    const issuer = await db.query(`insert into issuers(issuer_id,canonical_name_en)
      values(gen_random_uuid(),'Fixture') returning issuer_id`);
    await db.query(`insert into issuer_securities(issuer_id,ticker,share_class,valid_from,valid_from_method,source)
      values($1,'600519.SH','A',$2,'curated','fixture')`, [issuer.rows[0].issuer_id, day]);
  };

  it('restricts reader EXECUTE to invoker resolution and search functions under hosted grants', async () => {
    await expect(checkEntityFunctionAccess(db)).resolves.toBeUndefined();
  });

  it('filters projected identifiers by scheme for each reader role', async () => {
    const listing = await stock();
    await attach('2012-01-01');
    await db.query("update issuer_securities set isin='CN1234567890' where ticker='600519.SH'");
    await db.query(`insert into security_aliases(ticker,alias,alias_type,source)
      values('600519.SH','vendor1','vendor','tushare')`);
    const instrument = (await db.query('select instrument_id from listings where id=$1', [listing])).rows[0].instrument_id;
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await db.query('set local role ' + role);
      const service = role === 'service_role';
      expect(await find()).toBe(listing);
      expect(await tickerForListing(client, listing)).toBe('600519.SH');
      expect(await resolveIdentifier(client, 'TUSHARE', 'vendor1'))
        .toEqual(service ? { target_type: 'Listing', target_id: listing } : null);
      expect(await resolveIdentifier(client, 'ISIN', 'CN1234567890'))
        .toEqual(service ? { target_type: 'Instrument', target_id: instrument } : null);
      if (service) expect((await db.query('select * from public.entity_master_drift()')).rows).toEqual([]);
      await db.query('reset role');
    }
  });

  it('1. selects the owner on either side of a ticker change', async () => {
    const first = await stock();
    await attach('2012-01-01');
    await db.query("update issuer_securities set valid_to='2020-01-01',valid_to_method='ticker_change' where ticker='600519.SH'");
    await attach('2020-01-01');
    const second = await current();
    expect(second).not.toBe(first);
    expect(await find('2011-12-31')).toBeNull();
    expect(await find('2012-01-01')).toBe(first);
    expect(await find('2019-12-31')).toBe(first);
    expect(await find('2020-01-01')).toBe(second);
  });

  it.each([false, true])('2. excludes the delisting day and later dates (linked=%s)', async linked => {
    const id = await stock();
    if (linked) await attach('2012-01-01');
    await db.query("update stocks_universe set list_status='delisted',delist_date='2020-01-01' where ticker='600519.SH'");
    expect(await find('2019-12-31')).toBe(id);
    expect(await find('2020-01-01')).toBeNull();
    expect(await find('2020-01-02')).toBeNull();
  });

  it('3. treats an unknown start as unbounded and permits public resolution', async () => {
    const id = await stock();
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await db.query('set local role ' + role);
      expect(await resolveIdentifier(client, 'OSA_TICKER', '600519.SH', '0001-01-01'))
        .toEqual({ target_type: 'Listing', target_id: id });
      await db.query('reset role');
    }
  });

  it('4. permits touching windows and rejects overlap', async () => {
    const id = await stock();
    await db.query("update identifiers set valid_to='2020-01-01' where scheme='OSA_TICKER' and target_id=$1", [id]);
    const add = (day: string) => db.query(`insert into identifiers(scheme,value,target_type,target_id,valid_from)
      values('OSA_TICKER','600519.SH','Listing',$1,$2)`, [id, day]);
    await add('2020-01-01');
    await expect(add('2019-12-31')).rejects.toMatchObject({ code: '23P01' });
  });

  it('5. normalizes prefixes, suffixes and bare codes', async () => {
    const id = await stock();
    expect(id).toBeTruthy();
    for (const ticker of ['SH600519', '600519.SS', '600519', '600519.SH']) {
      expect(await listingForTicker(client, ticker)).toBe(id);
    }
  });

  it('6. reverses a listing at the requested date', async () => {
    const id = await stock();
    await db.query("update identifiers set valid_to='2020-01-01' where scheme='OSA_TICKER' and target_id=$1", [id]);
    await db.query(`insert into identifiers(scheme,value,target_type,target_id,valid_from)
      values('OSA_TICKER','600520.SH','Listing',$1,'2020-01-01')`, [id]);
    expect(await tickerForListing(client, id, '2019-12-31')).toBe('600519.SH');
    expect(await tickerForListing(client, id, '2020-01-01')).toBe('600520.SH');
    expect(await tickerForListing(client, id)).toBe('600520.SH');
  });

  it('7. returns null for unknown schemes, codes and listings', async () => {
    await stock();
    expect(await resolveIdentifier(client, 'UNKNOWN', '600519.SH')).toBeNull();
    expect(await resolveIdentifier(client, 'OSA_TICKER', 'ZXMISS')).toBeNull();
    expect(await listingForTicker(client, '!')).toBeNull();
    expect(await tickerForListing(client, '00000000-0000-0000-0000-000000000000')).toBeNull();
  });
});
