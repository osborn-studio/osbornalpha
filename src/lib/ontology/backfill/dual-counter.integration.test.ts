import { readFileSync } from 'node:fs';
import type { Pool, PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pgTableClient } from '../../db/pg-table-client';
import { freshMigratedDatabase, type FreshDatabase } from '../../documents/fresh-db';
import { parseSubmissions } from '../../entities/identifiers/sec-submissions';
import { applySubmissionsEvidence } from '../../entities/submissions-evidence';
import { applyDualCounters, loadDualCounterInputs, planDualCounters } from './dual-counter';

describe.skipIf(!process.env.S4_TEST_STATE)('B7 and B4 as service_role', () => {
  let database: FreshDatabase;
  let db: PoolClient;
  const hk = '07811.HK', rmb = '87811.HK';
  const workbook = { sha256:'fixture', otherCurrencyRefs:[], issues:[], pairs:[{
    hkdCode:'07811', rmbCode:'87811', name:'FIXTURE', category:'Equity', isin:'HK0000781111', row:2,
  }] };
  const rows = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows;
  const tables = () => pgTableClient(db as unknown as Pool);
  const plan = async () => planDualCounters(await loadDualCounterInputs(tables(), workbook));
  type MergeArgs = NonNullable<Awaited<ReturnType<typeof plan>>['candidates'][number]['args']>;
  const merge = async (args: MergeArgs) => (await rows(
    'select merge_dual_counter($1,$2,$3,$4,$5,$6) as status',
    [args.p_hkd_ticker,args.p_rmb_ticker,args.p_hkd_listing,args.p_rmb_listing,args.p_hkd_instrument,args.p_former],
  ))[0].status;
  const run = async (apply = true) => applyDualCounters(tables(), await plan(), { apply });
  const drift = () => rows('select * from entity_master_drift()');
  const counts = () => rows(`select (select count(*) from instruments) instruments,
    (select count(*) from listings) listings, (select count(*) from identifiers) identifiers,
    (select count(*) from stocks_universe) stocks`);
  const current = async (ticker: string) => (await rows(`select s.listing_id,l.instrument_id,
    i.issuer_id,i.name_zh,l.trading_currency,s.currency,instrument_lead_listing(i.id) as lead_id
    from stocks_universe s join listings l on l.id=s.listing_id
    join instruments i on i.id=l.instrument_id where ticker=$1`, [ticker]))[0];
  const resolve = (ticker: string) => rows("select * from resolve_identifier('OSA_TICKER',$1,'2021-01-01')", [ticker]);
  const issuer = async () => (await rows(`insert into issuers(issuer_id,canonical_name_en)
    values(gen_random_uuid(),'Fixture') returning issuer_id`))[0].issuer_id;
  const link = (ticker: string, id: string, isin: string | null = null) => rows(`insert into issuer_securities
    (ticker,issuer_id,isin,share_class,valid_from,valid_from_method,source)
    values($1,$2,$3,'common','2020-01-01','curated','fixture')`, [ticker,id,isin]);
  const member = (ticker: string) => rows(`insert into security_universe_memberships(ticker,universe,as_of_date,source)
    values($1,'sp500','2021-01-01','fixture')`, [ticker]);

  beforeAll(async () => {
    database = await freshMigratedDatabase(JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8')).adminUrl);
  }, 120_000);
  afterAll(async () => { await database?.drop(); });
  beforeEach(async () => {
    db = await database.pool.connect();
    await db.query('begin');
    await db.query('set local role service_role');
    await rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type,currency,list_date)
      values($1,'Fixture','HK','HKEX','stock','HKD','2020-01-01'),
            ($2,'Fixture RMB','HK','HKEX','stock','HKD','2020-01-01')`, [hk,rmb]);
  });
  afterEach(async () => {
    try { await db.query('rollback'); } finally { db.release(); }
  });

  it('keeps both code windows and listing IDs, removes only the former instrument and replays without writes', async () => {
    const a = await current(hk), b = await current(rmb);
    expect(a.listing_id).not.toBe(b.listing_id);
    expect(a.instrument_id).not.toBe(b.instrument_id);
    const checkCodes = async () => {
      expect(await resolve(hk)).toEqual([{ target_type:'Listing', target_id:a.listing_id }]);
      expect(await resolve(rmb)).toEqual([{ target_type:'Listing', target_id:b.listing_id }]);
    };
    await checkCodes();
    expect(await drift()).toEqual([]);
    const before = await counts();
    expect(await run(false)).toMatchObject({ writes:0, counts:{ would_merge:1, trading_currency_mismatch:1 } });
    expect(await counts()).toEqual(before);
    expect(await current(rmb)).toEqual(b);
    const [unrelated] = await rows("insert into instruments(instrument_type) values('equity') returning id");
    expect(await run()).toMatchObject({ writes:2, counts:{ merged:1 } });
    expect(await rows('select id from instruments where id in ($1,$2)', [b.instrument_id,unrelated.id])).toEqual([unrelated]);
    expect(await current(rmb)).toMatchObject({ listing_id:b.listing_id, instrument_id:a.instrument_id,
      trading_currency:'HKD', currency:'HKD', lead_id:a.listing_id });
    expect(await current(hk)).toEqual(a);
    await checkCodes();
    expect(await drift()).toEqual([]);
    expect(await run()).toMatchObject({ writes:0, counts:{ already_merged:1 } });
  });

  it('follows only the lead across re-projections and switches after delisting', async () => {
    await run();
    const a = await current(hk), b = await current(rmb);
    await rows("update stocks_universe set name='New primary' where ticker=$1", [hk]);
    expect((await current(rmb)).name_zh).toBe('New primary');
    expect(await drift()).toEqual([]);
    await rows("update stocks_universe set name='New secondary',currency='CNY' where ticker=$1", [rmb]);
    expect(await current(rmb)).toMatchObject({ instrument_id:a.instrument_id, name_zh:'New primary', trading_currency:'CNY' });
    expect(await drift()).toEqual([]);
    await rows("update stocks_universe set list_status='delisted',delist_date='2023-01-01' where ticker=$1", [hk]);
    await rows('select project_security($1)', [rmb]);
    expect(await current(hk)).toMatchObject({ instrument_id:a.instrument_id, lead_id:b.listing_id, name_zh:'New secondary' });
    expect(await drift()).toEqual([]);
    await rows("update stocks_universe set list_status='delisted',delist_date='2024-01-01' where ticker=$1", [rmb]);
    await rows('select project_security($1)', [hk]);
    expect(await current(rmb)).toMatchObject({ lead_id:a.listing_id, name_zh:'New primary' });
    expect(await drift()).toEqual([]);
  });

  it('keeps the lead issuer and ISIN through a sparse sibling link and flags distinct ISINs', async () => {
    await run();
    const id = await issuer();
    await link(hk,id,'HK0000781111');
    expect((await current(rmb)).issuer_id).toBe(id);
    expect(await drift()).toEqual([]);
    // Legacy issuer_securities excludes overlapping assignments of the same ISIN.
    await link(rmb,id);
    expect(await drift()).toEqual([]);
    await rows("update issuer_securities set isin='HK0000781122' where ticker=$1", [rmb]);
    expect(await drift()).toContainEqual(expect.objectContaining({ category:'identifier_mismatch',
      detail:{ scheme:'ISIN', reason:'conflicting_isins' } }));
    await rows('update issuer_securities set isin=null where ticker=$1', [rmb]);
    expect(await rows("select value from identifiers where scheme='ISIN' and valid_to is null"))
      .toEqual([{ value:'HK0000781111' }]);
    expect(await drift()).toEqual([]);
  });

  it('keeps sibling membership and ISIN when a counter leaves the index and is retired', async () => {
    await run();
    await link(hk,await issuer(),'HK0000781111');
    await member(hk);
    await member(rmb);
    await rows('update security_universe_memberships set is_active=false where ticker=$1', [rmb]);
    expect(await drift()).toEqual([]);
    await rows('delete from stocks_universe where ticker=$1', [rmb]);
    expect(await drift()).toEqual([]);
    expect(await rows('select count(*)::int n from index_memberships where valid_to is null')).toEqual([{ n:1 }]);
    expect(await rows("select value from identifiers where scheme='ISIN' and valid_to is null"))
      .toEqual([{ value:'HK0000781111' }]);
  });

  it('closes the last index assignment when its sole contributing counter disappears', async () => {
    await run();
    await member(rmb);
    await rows('delete from stocks_universe where ticker=$1', [rmb]);
    expect(await rows('select id from index_memberships where valid_to is null')).toEqual([]);
    expect(await drift()).toEqual([]);
  });

  it.each(['different_issuers','instrument_identifiers','index_memberships'])('protects %s', async reason => {
    if (reason === 'different_issuers') {
      await link(hk,await issuer());
      await link(rmb,await issuer());
    } else if (reason === 'instrument_identifiers') {
      const id = await issuer();
      await link(hk,id);
      await link(rmb,id,'HK0000781111');
    } else await member(rmb);
    const before = await current(rmb);
    expect(await run()).toMatchObject({ writes:0, pairs:[{ outcome:'needs_review', reason }] });
    expect(await current(rmb)).toEqual(before);
  });

  it('distinguishes invalid arguments, stale ticker mappings and a completed replay', async () => {
    const old = await plan();
    const args = old.candidates[0].args!;
    expect(await merge({ ...args, p_former:args.p_hkd_instrument })).toBe('invalid_arguments');
    expect(await merge({ ...args, p_hkd_listing:args.p_rmb_listing, p_rmb_listing:args.p_hkd_listing }))
      .toBe('stale_listing');
    expect(await merge(args)).toBe('merged');
    expect(await merge(args)).toBe('replay_noop');
    expect(await applyDualCounters(tables(),old,{ apply:true })).toMatchObject({
      writes:0, pairs:[{ outcome:'already_merged', reason:'replay_noop' }],
    });
  });

  it.each(['issuer_conflict','second_counter_issuer_only','former_has_identifiers','former_has_index_memberships',
    'repoint_lost'])('returns and reports %s when conditions change after planning', async reason => {
    const old = await plan();
    if (reason === 'issuer_conflict') {
      await link(hk,await issuer());
      await link(rmb,await issuer());
    } else if (reason === 'second_counter_issuer_only') {
      await link(rmb,await issuer());
    } else if (reason === 'former_has_identifiers') {
      const id = await issuer();
      await link(hk,id);
      await link(rmb,id,'HK0000781111');
    } else if (reason === 'former_has_index_memberships') {
      await member(rmb);
    } else {
      // Row locks prevent an ordinary race here. Suppress the guarded update
      // in this transaction only, then exercise the RPC as service_role.
      await db.query(`reset role;
        create function public.skip_repoint() returns trigger language plpgsql as $$
          begin return null; end $$;
        create trigger skip_repoint before update of instrument_id on public.listings
          for each row execute function public.skip_repoint();
        set local role service_role`);
    }
    const before = await current(rmb);
    expect(await merge(old.candidates[0].args!)).toBe(reason);
    expect(await applyDualCounters(tables(),old,{ apply:true })).toMatchObject({
      writes:0, counts:{ needs_review:1 }, pairs:[{ outcome:'needs_review', reason }],
    });
    expect(await current(rmb)).toEqual(before);
  });

  it('cleans only the recorded orphan when replaying an interrupted repoint', async () => {
    const old = await plan();
    const b = await current(rmb);
    await rows(`update listings set instrument_id=$1 where id=$2`, [(await current(hk)).instrument_id,b.listing_id]);
    const [other] = await rows("insert into instruments(instrument_type) values('equity') returning id");
    expect(await applyDualCounters(tables(),old,{ apply:true })).toMatchObject({
      writes:1, pairs:[{ outcome:'already_merged', reason:'cleaned_former' }],
    });
    expect(await rows('select id from instruments where id in ($1,$2)', [other.id,b.instrument_id])).toEqual([other]);
    expect((await run()).writes).toBe(0);
  });

  it('reports a stale plan, an absent stock and an unprojected ticker', async () => {
    const old = await plan();
    const b = await current(rmb);
    const [other] = await rows("insert into instruments(instrument_type) values('equity') returning id");
    await rows('update listings set instrument_id=$1 where id=$2', [other.id,b.listing_id]);
    expect(await merge(old.candidates[0].args!)).toBe('stale_instrument');
    expect(await applyDualCounters(tables(),old,{ apply:true })).toMatchObject({
      writes:0, pairs:[{ outcome:'needs_review', reason:'stale_instrument' }],
    });
    await rows('delete from stocks_universe where ticker=$1', [rmb]);
    expect(await run()).toMatchObject({ pairs:[{ outcome:'one_side_missing', missing:[rmb] }] });
    await rows("update stocks_universe set list_status='pending' where ticker=$1", [hk]);
    expect(await run()).toMatchObject({ pairs:[{ missing:[hk,rmb] }] });
  });

  it('denies public execution of the lead selector', async () => {
    expect(await rows(`select has_function_privilege('anon','instrument_lead_listing(uuid)','execute') as anon,
      has_function_privilege('authenticated','instrument_lead_listing(uuid)','execute') as authenticated`))
      .toEqual([{ anon:false, authenticated:false }]);
  });

  it('B4 leaves former names from submissions in aliases through backfill', async () => {
    const id = await issuer(), name = 'FORMER FIXTURE HOLDINGS';
    await rows(`insert into stocks_universe(ticker,name,market,exchange,currency,list_date)
      values('ZXFX','Fixture','US','NYSE','USD','2020-01-01')`);
    await link('ZXFX',id);
    const parsed = parseSubmissions(JSON.stringify({ cik:'1717171', tickers:['ZXFX'], formerNames:[{ name }],
      filings:{ files:[], recent:{ accessionNumber:[], filingDate:[], form:[] } } }));
    const result = await applySubmissionsEvidence(tables(), { issuerId:id, primaryTicker:'ZXFX',
      asOf:'2025-01-01', batchId:id, dataset:'fixture', universe:new Set(['ZXFX']),
      snapshot:{ parsed, cik:parsed.cik, fetchedAt:'2025-01-01T00:00:00Z', complete:true, pages:[],
        main:{ name:'fixture', path:'fixture', sha256:'0'.repeat(64) } } });
    expect(result.counts.inserted).toBe(1);
    await rows('select entity_master_backfill()');
    expect(await rows("select alias_type,source from security_aliases where ticker='ZXFX' and alias=$1", [name]))
      .toEqual([{ alias_type:'name', source:'sec_submissions' }]);
    expect(await rows('select id from identifiers where value=$1', [name])).toEqual([]);
    expect(await drift()).toEqual([]);
  });
});
