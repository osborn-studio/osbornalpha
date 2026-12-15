import { readFileSync } from 'node:fs';
import type { Pool, PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pgTableClient } from '../../db/pg-table-client';
import { freshMigratedDatabase, type FreshDatabase } from '../../documents/fresh-db';
import { attachSecurity } from '../../entities/securities';
import { applyDualCounters, loadDualCounterInputs, planDualCounters } from './dual-counter';
import { applyHkIssuers, instrumentLeadListings, loadHkIssuerInputs, planHkIssuers } from './hk-issuers';

describe.skipIf(!process.env.S4_TEST_STATE)('B5/B6 HK issuer projection as service_role', () => {
  let database: FreshDatabase;
  let db: PoolClient;
  const hk = '07811.HK';
  const counter = '87811.HK';
  const listed = '2020-01-01';
  const asOf = '2026-12-01';
  const rows = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows;
  const tables = () => pgTableClient(db as unknown as Pool);
  beforeAll(async () => {
    database = await freshMigratedDatabase(JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8')).adminUrl);
  }, 120_000);
  afterAll(async () => { await database?.drop(); });
  beforeEach(async () => {
    db = await database.pool.connect();
    await db.query('begin');
    await db.query('set local role service_role');
    await rows(`insert into stocks_universe(ticker,name,name_en,market,exchange,asset_type,currency,list_date)
      values($1,'示例控股','Fixture Holdings','HK','HKEX','stock','HKD',$2)`, [hk, listed]);
  });
  afterEach(async () => {
    try { await db.query('rollback'); } finally { db.release(); }
  });

  async function run(apply = true) {
    const client = tables();
    return applyHkIssuers(client, planHkIssuers(await loadHkIssuerInputs(client), asOf), { apply });
  }
  async function seedIssuer(orphan = false) {
    const [issuer] = await rows(`insert into issuers(issuer_id,canonical_name_en,hkex_stock_code_primary,provenance)
      values(gen_random_uuid(),'Fixture Ltd','07811',$1) returning issuer_id`, [orphan ? { backfill: 'B6' } : {}]);
    return issuer.issuer_id as string;
  }
  const projection = async (ticker: string) => (await rows(`select l.id listing_id,i.id instrument_id,i.issuer_id,i.share_class
    from stocks_universe s join listings l on l.id=s.listing_id join instruments i on i.id=l.instrument_id
    where s.ticker=$1`, [ticker]))[0];
  const counts = () => rows(`select (select count(*) from issuers) issuers,
    (select count(*) from issuer_securities) links, (select count(*) from issuer_identifier_claims) claims,
    (select count(*) from instruments) instruments, (select count(*) from listings) listings,
    (select count(*) from identifiers) identifiers`);
  const drift = () => rows('select * from entity_master_drift()');

  it('B5 projects an H link to the existing A issuer', async () => {
    const issuer_id = await seedIssuer();
    const a = '781011.SH';
    await rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type,currency,list_date)
      values($1,'示例控股','A','SSE','stock','CNY',$2)`, [a, listed]);
    const link = { issuer_id, source: 'fixture', valid_from: listed, valid_from_method: 'listing_date' } as const;
    expect(await attachSecurity(tables(), { ...link, ticker: a, share_class: 'A' })).toBe('inserted');
    expect(await attachSecurity(tables(), { ...link, ticker: hk, share_class: 'H' })).toBe('inserted');
    expect(await projection(hk)).toMatchObject({ issuer_id, share_class: 'H' });
    expect(await drift()).toEqual([]);
  });

  it('B6 dry run preserves counts, creation projects the HKEX code, and replay writes nothing', async () => {
    const before = await counts();
    expect(await run(false)).toMatchObject({ writes: 0, counts: { create_issuer: 1 } });
    expect(await counts()).toEqual(before);
    expect(await run()).toMatchObject({ writes: 2, counts: { create_issuer: 1 } });
    const [issuer] = await rows("select issuer_id from issuers where hkex_stock_code_primary='07811'");
    const listing = await projection(hk);
    expect(listing).toMatchObject({ issuer_id: issuer.issuer_id, share_class: 'common' });
    expect(await rows(`select value from identifiers where scheme='HKEX_CODE' and target_type='Listing'
      and target_id=$1 and valid_to is null`, [listing.listing_id])).toEqual([{ value: '07811' }]);
    const after = await counts();
    expect((await run()).writes).toBe(0);
    expect(await counts()).toEqual(after);
    expect(await drift()).toEqual([]);
  });

  it('files a single pending full-name claim without creating or attaching an issuer', async () => {
    const issuer_id = await seedIssuer();
    await rows("update issuers set canonical_name_zh='示例实业股份有限公司', canonical_name_en=null where issuer_id=$1",
      [issuer_id]);
    await rows("update stocks_universe set full_name='示例实业有限公司' where ticker=$1", [hk]);
    const before = await rows('select issuer_id from issuers order by issuer_id');
    expect((await run()).counts.claim_name_match).toBe(1);
    expect((await run()).writes).toBe(0);
    expect(await rows('select issuer_id from issuers order by issuer_id')).toEqual(before);
    expect((await projection(hk)).issuer_id).toBeNull();
    expect(await rows('select issuer_id,status,op,detail from issuer_identifier_claims where value=$1', [hk]))
      .toMatchObject([{ issuer_id, status: 'pending', op: 'attach_security', detail: {
        evidence_kind: 'name_match', evidence: { matched_on: 'full_name' }, target: { issuer_id }, params: { ticker: hk, valid_from: listed } } }]);
  });

  it('resumes a B6 orphan before considering its matching name', async () => {
    const issuer_id = await seedIssuer(true);
    expect(await run()).toMatchObject({ writes: 1, counts: { reuse_orphan: 1 } });
    expect(await projection(hk)).toMatchObject({ issuer_id });
    expect(await drift()).toEqual([]);
  });

  async function addCounter(merge = true) {
    await rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type,currency,list_date)
      values($1,'示例控股-R','HK','HKEX','stock','CNY',$2)`, [counter, listed]);
    if (!merge) return;
    const primary = await projection(hk);
    const other = await projection(counter);
    await rows('update listings set instrument_id=$1 where id=$2', [primary.instrument_id, other.listing_id]);
    await rows('delete from instruments where id=$1', [other.instrument_id]);
  }

  async function mergeCounters() {
    const client = tables();
    const inputs = await loadDualCounterInputs(client, { sha256: 'fixture', issues: [], otherCurrencyRefs: [],
      pairs: [{ hkdCode: '07811', rmbCode: '87811', row: 2, name: 'Fixture', category: 'Equity', isin: null }] });
    return applyDualCounters(client, planDualCounters(inputs), { apply: true });
  }

  it('defers RMB when B6 runs first, merges with only the HKD issuer, then attaches the sibling', async () => {
    await addCounter(false);
    expect(await run()).toMatchObject({ writes: 2, counts: { create_issuer: 1, claim_name_match: 0 },
      samples: { unmerged_second_counter: [{ ticker: counter }] } });
    const { issuer_id, instrument_id } = await projection(hk);
    expect(issuer_id).toBeTruthy();
    expect((await projection(counter)).issuer_id).toBeNull();
    expect(await rows('select value from issuer_identifier_claims where value=$1', [counter])).toEqual([]);
    expect(await mergeCounters()).toMatchObject({ pairs: [{ outcome: 'merged', reason: 'merged' }] });
    await rows('select project_security($1)', [hk]);
    await rows('select project_security($1)', [counter]);
    expect(await projection(counter)).toMatchObject({ issuer_id, instrument_id });
    expect(await drift()).toEqual([]);
    expect(await run()).toMatchObject({ writes: 1, samples: { attach_sibling: [{ ticker: counter, issuer_id }] } });
    expect(await rows("select issuer_id from issuers where provenance->>'backfill'='B6'")).toEqual([{ issuer_id }]);
    expect(await rows('select ticker from issuer_securities where issuer_id=$1 and valid_to is null order by ticker',
      [issuer_id])).toEqual([{ ticker: hk }, { ticker: counter }]);
    expect(await drift()).toEqual([]);
  });

  it('leaves the RMB-only issuer and its link intact until HKD is attached', async () => {
    await addCounter(false);
    const issuer_id = await seedIssuer();
    expect(await attachSecurity(tables(), { issuer_id, ticker: counter, share_class: 'common',
      valid_from: listed, valid_from_method: 'listing_date', source: 'fixture' })).toBe('inserted');
    const before = await projection(counter);
    expect(before.issuer_id).toBe(issuer_id);
    expect(await mergeCounters()).toMatchObject({ writes: 0,
      pairs: [{ outcome: 'needs_review', reason: 'second_counter_issuer_only' }] });
    expect(await projection(counter)).toEqual(before);
    expect((await projection(hk)).issuer_id).toBeNull();
    expect(await rows('select issuer_id from issuer_securities where ticker=$1 and valid_to is null', [counter]))
      .toEqual([{ issuer_id }]);
    expect(await drift()).toEqual([]);
  });

  it('matches the SQL lead before and after the smaller ticker delists', async () => {
    await addCounter();
    const primary = await projection(hk);
    const checkLead = async (expected: string) => {
      const [sql] = await rows('select public.instrument_lead_listing($1) as lead_id', [primary.instrument_id]);
      expect(sql.lead_id).toBe(expected);
      expect(instrumentLeadListings(await loadHkIssuerInputs(tables())).get(primary.instrument_id)?.listing_id).toBe(sql.lead_id);
    };
    await checkLead(primary.listing_id);
    await rows("update stocks_universe set list_status='delisted',delist_date='2023-01-01' where ticker=$1", [hk]);
    await checkLead((await projection(counter)).listing_id);
  });

  it('keeps the RMB counter waiting across replays of a pending HKD name claim', async () => {
    const issuer_id = await seedIssuer();
    await addCounter();
    const before = await rows('select issuer_id from issuers order by issuer_id');
    expect(await run()).toMatchObject({ writes: 1, counts: { claim_name_match: 1, waiting_for_lead: 1 } });
    expect(await run()).toMatchObject({ writes: 0, counts: { waiting_for_lead: 1 } });
    expect(await rows('select issuer_id from issuers order by issuer_id')).toEqual(before);
    expect(await rows('select ticker from issuer_securities where ticker in ($1,$2)', [hk, counter])).toEqual([]);
    expect(await rows('select issuer_id,value,status from issuer_identifier_claims where value in ($1,$2)', [hk, counter]))
      .toEqual([{ issuer_id, value: hk, status: 'pending' }]);
    expect(await drift()).toEqual([]);
  });

  it('creates one issuer and attaches both counters in the first apply', async () => {
    await addCounter();
    expect(await run()).toMatchObject({ writes: 3, counts: { create_issuer: 1, attach_sibling: 1 } });
    const { issuer_id } = await projection(hk);
    expect(issuer_id).toBeTruthy();
    expect(await rows(`select ticker,issuer_id from issuer_securities
      where ticker in ($1,$2) and valid_to is null order by ticker`, [hk, counter]))
      .toEqual([{ ticker: hk, issuer_id }, { ticker: counter, issuer_id }]);
    const after = await counts();
    expect((await run()).writes).toBe(0);
    expect(await counts()).toEqual(after);
    expect(await drift()).toEqual([]);
  });

  it('defers an unmerged second counter even when the HKD ticker is already linked', async () => {
    await run();
    await addCounter(false);
    const before = await counts();
    expect(await run()).toMatchObject({ writes: 0, counts: { unmerged_second_counter: 1 } });
    expect(await counts()).toEqual(before);
  });

  it('attaches the second counter to its linked sibling', async () => {
    await run();
    await addCounter();
    expect((await run()).counts.attach_sibling).toBe(1);
    expect(await drift()).toEqual([]);
  });
});
