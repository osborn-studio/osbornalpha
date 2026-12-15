import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshMigratedDatabase, type FreshDatabase } from '../documents/fresh-db';

describe.skipIf(!process.env.S4_TEST_STATE)('entity master projection', () => {
  let database: FreshDatabase;
  let db: PoolClient;
  beforeAll(async () => {
    database = await freshMigratedDatabase(JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8')).adminUrl);
  }, 120_000);
  afterAll(async () => { await database?.drop(); });
  beforeEach(async () => {
    db = await database.pool.connect();
    await db.query('begin');
  });
  afterEach(async () => {
    try { await db.query('rollback'); } finally { db.release(); }
  });

  const rows = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
  const drift = () => rows('select category,key from entity_master_drift() order by category,key');
  const stock = () => rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type,currency,list_date)
    values ('781001.SH','Fixture','A','SSE','stock','CNY','2010-01-01')`);
  const issuer = async () => (await rows(`insert into issuers(issuer_id,canonical_name_en)
    values(gen_random_uuid(),'Fixture') returning issuer_id`))[0].issuer_id as string;
  const attach = (id: string, start = '2012-01-01') => rows(`insert into issuer_securities
    (issuer_id,ticker,share_class,valid_from,valid_from_method,source)
    values($1,'781001.SH','A',$2,'curated','fixture')`, [id, start]);
  const current = () => rows(`select s.listing_id,l.instrument_id,e.mic,e.country,i.issuer_id,i.share_class,
    i.instrument_type,l.status,l.valid_to::text,l.trading_currency from stocks_universe s
    join listings l on l.id=s.listing_id join instruments i on i.id=l.instrument_id
    join exchanges e on e.id=l.exchange_id where ticker='781001.SH'`);

  it('1. writes back an unlinked A listing with both codes and closes it on cascade delete', async () => {
    await stock();
    const [listing] = await current();
    expect(listing).toMatchObject({ instrument_type: 'equity', issuer_id: null, share_class: null,
      mic: 'XSHG', country: 'CN', trading_currency: 'CNY' });
    const codes = () => rows('select scheme,value,valid_to is null as active from identifiers where target_id=$1 order by scheme', [listing.listing_id]);
    expect(await codes()).toEqual([{ scheme: 'EXCH_LOCAL', value: '781001', active: true },
      { scheme: 'OSA_TICKER', value: '781001.SH', active: true }]);
    await rows("insert into security_aliases(alias,ticker,alias_type,source) values('v','781001.SH','vendor','tushare')");
    await rows("insert into security_universe_memberships(ticker,universe,as_of_date,source) values('781001.SH','star50','2020-01-01','test')");
    await rows("delete from stocks_universe where ticker='781001.SH'");
    expect(await codes()).toEqual(Array(3).fill(expect.objectContaining({ active: false })));
    expect(await rows('select valid_to is null as active from index_memberships where instrument_id=$1', [listing.instrument_id]))
      .toEqual([{ active: false }]);
    expect(await drift()).toEqual([]);
  });

  it('2. enriches the same instrument and copies ownership evidence and security identifiers', async () => {
    await stock();
    const [before] = await current();
    const id = await issuer();
    await attach(id);
    expect(await current()).toEqual([{ ...before, issuer_id: id, share_class: 'A' }]);
    await rows("update issuer_securities set isin='CN1234567890',figi='BBG000000001' where issuer_id=$1", [id]);
    expect(await rows(`select scheme,target_id,valid_from::text,valid_from_method,valid_to_method from identifiers
      where scheme='OSA_TICKER' and value='781001.SH'`)).toEqual([{ scheme: 'OSA_TICKER', target_id: before.listing_id,
      valid_from: '2012-01-01', valid_from_method: 'curated', valid_to_method: null }]);
    const ids = () => rows(`select scheme,target_id from identifiers where scheme in ('ISIN','FIGI')
      and target_id in ($1,$2) and valid_to is null order by scheme`, [before.listing_id, before.instrument_id]);
    expect(await ids()).toEqual([{ scheme: 'FIGI', target_id: before.listing_id }, { scheme: 'ISIN', target_id: before.instrument_id }]);
    await rows("update issuer_securities set isin=null,figi='BBGAAAAAAAAA' where issuer_id=$1", [id]);
    expect(await ids()).toEqual([]);
    expect(await rows("select category,key,detail from entity_master_drift()")).toEqual([{
      category: 'identifier_mismatch', key: '781001.SH',
      detail: { scheme: 'FIGI', value: 'BBGAAAAAAAAA', missing: true },
    }]);
    await rows('update issuer_securities set figi=null where issuer_id=$1', [id]);
    await rows("update issuer_securities set valid_from='2011-01-01',valid_from_method='listing_date' where issuer_id=$1", [id]);
    expect(await rows("select target_id,valid_from::text,valid_from_method from identifiers where scheme='OSA_TICKER' and value='781001.SH'"))
      .toEqual([{ target_id: before.listing_id, valid_from: '2011-01-01', valid_from_method: 'listing_date' }]);
    expect(await drift()).toEqual([]);
  });

  it('3. distinguishes HK and US equity, ADR, exchange funds and convertible debt', async () => {
    await rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type,instrument_form,fund_subtype) values
      ('78901.HK','Fixture','HK','HKEX','stock',null,null),('ZXEQ','Fixture','US','NASDAQ','stock','common_stock',null),
      ('ZXADR','Fixture','US','NYSE','stock','adr',null),('781002.SH','Fixture','A','SSE','fund','fund_unit','etf'),
      ('781003.SZ','Fixture','A','SZSE','convertible_bond','bond',null)`);
    expect(await rows(`select ticker,mic,instrument_type,fund_kind from stocks_universe s join listings l on s.listing_id=l.id
      join exchanges e on e.id=l.exchange_id join instruments i on i.id=l.instrument_id where s.name='Fixture' order by ticker`))
      .toEqual([
        { ticker: '781002.SH', mic: 'XSHG', instrument_type: 'fund_unit', fund_kind: 'etf' },
        { ticker: '781003.SZ', mic: 'XSHE', instrument_type: 'debt', fund_kind: null },
        { ticker: '78901.HK', mic: 'XHKG', instrument_type: 'equity', fund_kind: null },
        { ticker: 'ZXADR', mic: 'XNYS', instrument_type: 'depositary_receipt', fund_kind: null },
        { ticker: 'ZXEQ', mic: 'XNAS', instrument_type: 'equity', fund_kind: null },
      ]);
    expect(await drift()).toEqual([]);
  });

  it('4. skips pending securities and indexes until eligible', async () => {
    await rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type,list_status) values
      ('ZXPEND','Fixture','US','NYSE','stock','pending'),('ZXIDX','Fixture','US','NYSE','index','listed')`);
    expect(await rows("select listing_id from stocks_universe where ticker in ('ZXPEND','ZXIDX')")).toEqual([{ listing_id: null }, { listing_id: null }]);
    await rows("update stocks_universe set list_status='listed' where ticker='ZXPEND'");
    expect(await rows("select listing_id from stocks_universe where ticker='ZXPEND'")).toEqual([{ listing_id: expect.any(String) }]);
    expect(await drift()).toEqual([]);
  });

  it('5. skips unknown exchange text and invalid local ticker formats', async () => {
    await rows(`insert into stocks_universe(ticker,name,market,exchange,asset_type) values
      ('ZXBAD','Fixture','US','ARCX','stock'),('INVALID!','Fixture','US','NASDAQ','stock')`);
    expect(await rows("select listing_id,project_security(ticker) as result from stocks_universe where ticker in ('ZXBAD','INVALID!')"))
      .toEqual(Array(2).fill({ listing_id: null, result: null }));
    expect(await rows("select id from identifiers where scheme='OSA_TICKER' and value='INVALID!'")).toEqual([]);
    expect(await drift()).toContainEqual({ category: 'unprojected', key: 'INVALID!' });
  });

  it('6. propagates suspension and delisting dates', async () => {
    await stock();
    await rows("update stocks_universe set list_status='paused' where ticker='781001.SH'");
    expect((await current())[0].status).toBe('suspended');
    await rows("update stocks_universe set list_status='delisted',delist_date='2020-01-01' where ticker='781001.SH'");
    expect((await current())[0]).toMatchObject({ status: 'delisted', valid_to: '2020-01-01' });
    expect(await drift()).toEqual([]);
  });

  it('7. preserves disjoint ownership windows and follows the new listing', async () => {
    await stock();
    const a = await issuer(), b = await issuer();
    await attach(a);
    const [first] = await current();
    await rows("update issuer_securities set valid_to='2020-01-01',valid_to_method='ticker_change' where issuer_id=$1", [a]);
    await attach(b, '2020-01-01');
    const [second] = await current();
    expect(second.listing_id).not.toBe(first.listing_id);
    expect(second.instrument_id).not.toBe(first.instrument_id);
    expect(await rows(`select d.target_id,i.issuer_id,d.valid_from::text,d.valid_to::text,d.valid_to_method
      from identifiers d join listings l on l.id=d.target_id join instruments i on i.id=l.instrument_id
      where d.scheme='OSA_TICKER' and d.value='781001.SH' order by d.valid_from`)).toEqual([
      { target_id: first.listing_id, issuer_id: a, valid_from: '2012-01-01', valid_to: '2020-01-01', valid_to_method: 'ticker_change' },
      { target_id: second.listing_id, issuer_id: b, valid_from: '2020-01-01', valid_to: null, valid_to_method: null },
    ]);
    expect(await drift()).toEqual([]);
  });

  it('8. closes changed and cleared issuer codes without removing history', async () => {
    const id = await issuer();
    const codes = () => rows("select value,valid_to is null as active from identifiers where target_id=$1 and scheme='CIK' order by value", [id]);
    for (const value of ['1717171', '2727272', null]) {
      await rows('update issuers set cik=$2 where issuer_id=$1', [id, value]);
      expect((await codes()).filter(r => r.active).map(r => r.value)).toEqual(value ? [value] : []);
    }
    expect(await codes()).toEqual([{ value: '1717171', active: false }, { value: '2727272', active: false }]);
    await rows("update issuers set cik='3737373' where issuer_id=$1", [id]);
    await rows('delete from issuers where issuer_id=$1', [id]);
    expect(await codes()).toEqual([]);
    expect(await drift()).toEqual([]);
  });

  it('9. projects only symbols and tushare vendor aliases and retires deleted aliases', async () => {
    await stock();
    await rows(`insert into security_aliases(ticker,alias,alias_type,source) values
      ('781001.SH','local','symbol','fixture'),('781001.SH','vendor1','vendor','tushare'),
      ('781001.SH','vendor2','vendor','other'),('781001.SH','nm','name','fixture'),
      ('781001.SH','py','pinyin','fixture'),('781001.SH','old','former_symbol','fixture')`);
    const [listing] = await current();
    expect(await rows('select scheme,value from identifiers where target_id=$1 order by scheme,value', [listing.listing_id]))
      .toEqual([{ scheme: 'EXCH_LOCAL', value: '781001' }, { scheme: 'EXCH_LOCAL', value: 'local' },
        { scheme: 'OSA_TICKER', value: '781001.SH' }, { scheme: 'TUSHARE', value: 'vendor1' }]);
    await rows("delete from security_aliases where ticker='781001.SH'");
    expect(await rows('select value from identifiers where target_id=$1 and valid_to is not null order by value', [listing.listing_id]))
      .toEqual([{ value: 'local' }, { value: 'vendor1' }]);
    expect(await drift()).toEqual([]);
  });

  it('10. opens and closes index windows and ignores product scopes', async () => {
    await stock();
    await rows(`insert into security_universe_memberships(ticker,universe,as_of_date,source)
      values('781001.SH','csi300','2021-01-01','fixture'),('781001.SH','a_stock','2021-01-01','fixture')`);
    const memberships = async () => rows(`select valid_from::text,valid_to::text,valid_from_method from index_memberships
      where instrument_id=$1`, [(await current())[0].instrument_id]);
    const initial = { valid_from: '2021-01-01', valid_to: null, valid_from_method: 'first_observed' };
    expect(await memberships()).toEqual([initial]);
    await rows("update security_universe_memberships set is_active=false where ticker='781001.SH'");
    await rows("update security_universe_memberships set is_active=true where ticker='781001.SH'");
    expect(await memberships()).toEqual([initial]);
    await rows("update security_universe_memberships set is_active=false,as_of_date='2022-01-01' where ticker='781001.SH'");
    expect(await memberships()).toEqual([{ ...initial, valid_to: '2022-01-01' }]);
    expect(await drift()).toEqual([]);
  });

  it('11. returns the same listing without increasing any projected row count', async () => {
    await stock();
    const [listing] = await current();
    const counts = () => rows(`select (select count(*) from listings) as l,(select count(*) from instruments) as i,
      (select count(*) from identifiers) as d,(select count(*) from index_memberships) as m`);
    const before = await counts();
    expect(await rows("select project_security('781001.SH') as id from generate_series(1,3)"))
      .toEqual(Array(3).fill({ id: listing.listing_id }));
    expect(await counts()).toEqual(before);
    expect(await drift()).toEqual([]);
  });

  it('12. projects staged sync, promotion and index snapshot writes as service_role', async () => {
    for (const signature of ['entity_master_backfill()', 'project_security(text)', 'project_issuer_identifiers(uuid)',
      'project_security_alias(text)', 'project_index_membership(text,text)']) {
      expect(await rows(`select has_function_privilege('anon',$1,'execute') as anon,
        has_function_privilege('authenticated',$1,'execute') as authenticated,
        has_function_privilege('service_role',$1,'execute') as service`, [signature]))
        .toEqual([{ anon: false, authenticated: false, service: true }]);
    }
    await rows('set local role service_role');
    const fixture = { ticker: '781001.SH', name: 'Fixture', market: 'A', exchange: 'SSE', asset_type: 'stock',
      list_status: 'listed', is_active: true, source: 'fixture' };
    const [run] = await rows("insert into security_sync_runs(source,scope,status) values('fixture','a_stock','staged') returning id");
    await rows(`insert into security_sync_staging(run_id,record_kind,natural_key,normalized_payload)
      values($1,'security','one',$2),($1,'security','two',$3)`, [run.id, fixture, { ...fixture, ticker: '781002.SH', exchange: '?' }]);
    await rows('select commit_security_sync($1)', [run.id]);
    expect((await current())[0].mic).toBe('XSHG');
    await rows("select promote_verified_security($1,'[]',$2)", [{ ...fixture, ticker: 'ZXUS', market: 'US', exchange: 'AMEX' },
      JSON.stringify([{ universe: 'sp500', as_of_date: '2022-01-01', source: 'fixture' }])]);
    await rows("select apply_index_membership('star50','2022-01-01','fixture',$1)", [Array.from({ length: 40 }, (_, i) => `${781001 + i}.SH`)]);
    expect(await rows(`select ticker,mic from stocks_universe s join listings l on l.id=s.listing_id
      join exchanges e on e.id=l.exchange_id join index_memberships m on m.instrument_id=l.instrument_id
      where ticker in ('781001.SH','781002.SH','ZXUS') order by ticker`)).toEqual([
      { ticker: '781001.SH', mic: 'XSHG' }, { ticker: 'ZXUS', mic: 'XASE' },
    ]);
  });

  it('4.1 reconciles projected securities, ownership changes, codes and memberships', async () => {
    await stock();
    const id = await issuer();
    await attach(id);
    await rows("update issuer_securities set valid_to='2020-01-01',valid_to_method='ticker_change' where issuer_id=$1", [id]);
    await attach(await issuer(), '2020-01-01');
    await rows("insert into security_aliases(alias,ticker,alias_type,source) values('v','781001.SH','vendor','tushare')");
    await rows("insert into security_universe_memberships(ticker,universe,as_of_date,source) values('781001.SH','star50','2020-01-01','test')");
    await rows(`insert into stocks_universe(ticker,name,market,asset_type,list_status) values
      ('ZXSKIP','Fixture','US','stock','pending'),('ZXIND','Fixture','US','index','listed')`);
    expect(await drift()).toEqual([]);
    await rows("update instruments set name_zh='Wrong' where id=$1", [(await current())[0].instrument_id]);
    await rows('delete from index_memberships');
    expect((await drift()).map(r => r.category)).toEqual(['instrument_mismatch', 'membership_mismatch']);
  });

  it('4.2 reports only the changed listing', async () => {
    await stock();
    await rows("update listings set status='suspended' where id=$1", [(await current())[0].listing_id]);
    expect(await drift()).toEqual([{ category: 'listing_mismatch', key: '781001.SH' }]);
  });

  it('4.3 reports a missing CIK and an unexpected one', async () => {
    const id = await issuer();
    await rows("update issuers set cik='1717171' where issuer_id=$1", [id]);
    await rows("delete from identifiers where scheme='CIK' and target_id=$1", [id]);
    expect(await drift()).toEqual([{ category: 'identifier_mismatch', key: id }]);
    await rows('update issuers set cik=null where issuer_id=$1', [id]);
    await rows("insert into identifiers(scheme,value,target_type,target_id) values('CIK','1717171','LegalEntity',$1)", [id]);
    expect(await drift()).toEqual([{ category: 'identifier_mismatch', key: id }]);
  });

  it('4.4 distinguishes unknown exchanges from malformed tickers and limits access', async () => {
    await rows(`insert into stocks_universe(ticker,name,market,exchange) values
      ('ZXBAD','Fixture','US','ARCX'),('INVALID!','Fixture','US','NASDAQ')`);
    expect(await drift()).toEqual([{ category: 'unknown_exchange', key: 'ZXBAD' }, { category: 'unprojected', key: 'INVALID!' }]);
    for (const fn of ['entity_master_drift()', 'entity_master_drift_summary()']) {
      expect(await rows(`select has_function_privilege('anon',$1,'execute') as anon,
        has_function_privilege('authenticated',$1,'execute') as authenticated,
        has_function_privilege('service_role',$1,'execute') as service`, [fn]))
        .toEqual([{ anon: false, authenticated: false, service: true }]);
    }
    await rows('set local role service_role');
    expect((await rows('select entity_master_drift_summary() as summary'))[0].summary)
      .toContainEqual({ category: 'unprojected', count: 1, keys: ['INVALID!'] });
  });

  it('4.5 ignores delisted history present only in the new tables', async () => {
    const [instrument] = await rows("insert into instruments(instrument_type) values('equity') returning id");
    const [listing] = await rows(`insert into listings(instrument_id,exchange_id,status,valid_to)
      select $1,id,'delisted','2010-01-01' from exchanges where mic='XNAS' returning id`, [instrument.id]);
    await rows(`insert into identifiers(scheme,value,target_type,target_id,valid_to)
      values('OSA_TICKER','ZXOLD','Listing',$1,'2010-01-01')`, [listing.id]);
    expect(await drift()).toEqual([]);
    await rows("update listings set status='listed',valid_to=null where id=$1", [listing.id]);
    await rows("update identifiers set valid_to=null where target_id=$1", [listing.id]);
    expect(await drift()).toEqual([{ category: 'identifier_mismatch', key: 'ZXOLD' }]);
  });

  it('4.6 replays the migration backfill over unprojected legacy data', async () => {
    const triggers = ['stocks_universe project_stock', 'issuers project_issuer', 'issuer_securities project_link',
      'security_aliases project_alias', 'security_universe_memberships project_membership'];
    const toggle = async (mode: string) => {
      for (const pair of triggers) {
        const [table, trigger] = pair.split(' ');
        await db.query(`alter table ${table} ${mode} trigger ${trigger}`);
      }
    };
    await toggle('disable');
    await stock();
    await rows("insert into stocks_universe(ticker,name,market,exchange) values('ZXNEW','Fixture','US','NASDAQ')");
    const id = await issuer();
    await rows("update issuers set cik='1717171' where issuer_id=$1", [id]);
    await attach(id);
    await rows("insert into security_aliases(alias,ticker,alias_type,source) values('v','781001.SH','vendor','tushare')");
    await rows(`insert into security_universe_memberships(ticker,universe,as_of_date,source) values
      ('781001.SH','star50','2020-01-01','test'),('781001.SH','csi300','2020-01-01','test'),
      ('ZXNEW','sp500','2020-01-01','test')`);
    expect(await drift()).toContainEqual({ category: 'unprojected', key: 'ZXNEW' });
    for (let i = 0; i < 2; i++) {
      await db.query('select public.entity_master_backfill()');
      if (i === 0) await toggle('enable');
      expect(await drift()).toEqual([]);
      expect(await rows("select valid_from_method from identifiers where value='ZXNEW' and scheme='OSA_TICKER'"))
        .toEqual([{ valid_from_method: 'first_observed' }]);
    }
  });

  it('deletes all issuer assignments while retaining strict listing delete protection', async () => {
    const id = await issuer();
    await rows("insert into identifiers(scheme,value,target_type,target_id) values('CIK','1717171','LegalEntity',$1)", [id]);
    await rows('delete from issuers where issuer_id=$1', [id]);
    expect(await rows('select id from identifiers where target_id=$1', [id])).toEqual([]);
    await stock();
    const [listing] = await current();
    await rows("delete from stocks_universe where ticker='781001.SH'");
    await expect(rows('delete from listings where id=$1', [listing.listing_id])).rejects.toMatchObject({ code: '23503', message: expect.stringContaining('Identifiers still reference') });
  });
});
