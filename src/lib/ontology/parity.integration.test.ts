import { readFileSync } from 'node:fs';
import type { Pool, PoolClient } from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { issuerIdsByPrefix, loadDirectoryLites, toDirectoryRows } from '../company/directory';
import type { CoverageRow } from '../company/types';
import { ident, pgTableClient, typeParsers } from '../db/pg-table-client';
import { freshMigratedDatabase, type FreshDatabase } from '../documents/fresh-db';
import { resolveIssuer } from '../entities/resolve';
import { searchSecurities } from '../securities/search';

describe.skipIf(!process.env.S4_TEST_STATE)('entity master read parity', () => {
  let database: FreshDatabase;
  let db: PoolClient;
  let id: string;
  const today = '2025-01-01';
  beforeAll(async () => {
    database = await freshMigratedDatabase(JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8')).adminUrl);
    db = await database.pool.connect();
    await db.query(`
      insert into source_audience values ('read-fixture','public');
      insert into stocks_universe(ticker,name,market,exchange,asset_type,instrument_form,source) values
        ('681001.SH','测试甲','A','SSE','stock',null,'read-fixture'),
        ('78901.HK','Fixture HK','HK','HKEX','stock',null,'read-fixture'),
        ('ZXEQ','Fixture US','US','NASDAQ','stock','common_stock','read-fixture'),
        ('ZXADR','Fixture ADR','US','NYSE','stock','adr','read-fixture'),
        ('ZXOLD','Fixture Old','US','NYSE','stock','common_stock','read-fixture'),
        ('681002.SH','Fixture Fund','A','SSE','fund','fund_unit','read-fixture'),
        ('181003.SZ','Fixture Bond','A','SZSE','convertible_bond','bond','read-fixture');
      update stocks_universe set pinyin='ceshijia',name_en='Fixture Alpha' where ticker='681001.SH';
      insert into security_aliases(alias,ticker,alias_type,source) values
        ('alpha test','681001.SH','name','read-fixture'),('zxalt','ZXEQ','symbol','read-fixture'),
        ('restricted-alias','ZXEQ','symbol','hidden-fixture'),
        ('vendor-fixture','ZXEQ','vendor','tushare');
      insert into stocks_universe(ticker,name,market,exchange,asset_type,source,list_status)
        values ('ZXPEND','Pending','US','NASDAQ','stock','read-fixture','pending');
    `);
    id = (await db.query(`insert into issuers(issuer_id,canonical_name_en,cik,lei)
      values(gen_random_uuid(),'Fixture','987654','HWUPKR0MPOU8FGXBT394') returning issuer_id`)).rows[0].issuer_id;
    await db.query(`with actor as (insert into auth.users(id) values(gen_random_uuid()) returning id), old as (insert into issuers(issuer_id,canonical_name_en,cik)
      values(gen_random_uuid(),'Old Fixture','987655') returning issuer_id)
      select set_merge(issuer_id,$1,actor.id) from old, actor`, [id]);
    await db.query(`insert into issuer_securities
      (issuer_id,ticker,valid_from,valid_to,valid_to_method,source,is_primary,isin,figi) values
      ($1,'681001.SH','2011-01-01',null,null,'fixture',false,null,null),
      ($1,'78901.HK','2012-01-01',null,null,'fixture',false,null,null),
      ($1,'ZXEQ','2013-01-01',null,null,'fixture',true,'US0378331005','BBG000000001'),
      ($1,'ZXADR','2014-01-01',null,null,'fixture',false,null,null),
      ($1,'ZXOLD','2010-01-01','2015-01-01','unrecorded','fixture',false,null,null)`, [id]);
    await db.query('set role anon');
  }, 120_000);
  afterAll(async () => { db?.release(true); await database?.drop(); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('resolves current, historical, merged and missing owners through the selected relations', async () => {
    const client = pgTableClient(db as unknown as Pool);
    const reads = vi.spyOn(client, 'select');
    for (const query of [
      ...['681001.SH','681001','SH681001','681001.SS','78901','78901.HK','ZXEQ.O','ZXADR',
        '681002.SH','181003.SZ','ZXOLD','ZXNONE'].map(ticker => ({ ticker })),
      { cik: '0987654' }, { cik: '987655' }, { lei: 'HWUPKR0MPOU8FGXBT394' }, { isin: 'US0378331005' },
    ]) {
      for (const asOf of [today, '2014-12-31', '2015-01-01']) {
        const opts = { asOf, includeExpired: asOf === today };
        vi.stubEnv('ENTITY_MASTER_READ', 'legacy');
        const legacy = await resolveIssuer(client, query, opts);
        reads.mockClear();
        vi.stubEnv('ENTITY_MASTER_READ', 'ontology');
        expect(await resolveIssuer(client, query, opts), JSON.stringify(query)).toEqual(legacy);
        expect(reads.mock.calls[0][0]).toBe('cik' in query || 'lei' in query ? 'identifiers' : 'entity_master_securities');
      }
    }
  });

  it('preserves search scores, ordering, alias visibility and display fields', async () => {
    const rpc = vi.fn(async (fn: string, args: {p_query:string;p_limit:number}) => ({
      data: (await db.query(`select * from ${ident(fn)}($1,$2)`, [args.p_query,args.p_limit])).rows, error: null,
    }));
    for (const term of ['681001.SH','6810','681001','78901','ZX','ZXADR','测试','ceshi','Fixture','alpha test','zxalt','ZXPEND','qqzzxx']) {
      vi.stubEnv('ENTITY_MASTER_READ', 'legacy');
      const legacy = await searchSecurities({rpc}, term, 10);
      expect(rpc.mock.lastCall?.[0]).toBe('search_securities');
      if (term !== 'qqzzxx') expect(legacy.length, term).toBeGreaterThan(0);
      vi.stubEnv('ENTITY_MASTER_READ', 'ontology');
      expect(await searchSecurities({rpc}, term, 10), term).toEqual(legacy);
      expect(rpc.mock.lastCall?.[0]).toBe('search_securities_v2');
    }
  });

  it('keeps alias audience checks even when the projected code is public', async () => {
    for (const alias of ['restricted-alias', 'vendor-fixture']) {
      const result = await db.query('select * from search_securities_v2($1)', [alias]);
      expect(result.rows.map(row => row.match_kind)).not.toContain('exact_alias');
    }
    try {
      await db.query('set role service_role');
      for (const alias of ['restricted-alias', 'vendor-fixture']) {
        const result = await db.query('select * from search_securities_v2($1)', [alias]);
        expect(result.rows[0]).toMatchObject({ t:'ZXEQ', match_kind:'exact_alias' });
      }
    } finally { await db.query('set role anon'); }
  });

  it('pages directory prefixes and loads the same company securities for each market', async () => {
    const tables = new Set<string>();
    const sb = { from(table:string) {
      tables.add(table);
      return { select(cols:string) {
        const page = (where:string, value:unknown) => {
          const order:string[] = [];
          return {
            order(col:string) { order.push(ident(col)); return this; },
            async range(from:number,to:number) {
              const text = `select ${cols.split(',').map(ident)} from ${ident(table)} where ${where}
                order by ${order} limit ${to-from+1} offset ${from}`;
              return { data:(await db.query({text,values:[value],types:typeParsers})).rows, error:null };
            },
          };
        };
        return {
          in: (col:string, ids:string[]) => page(ident(col)+' = any($1)', ids),
          or: () => page('canonical_name_en ilike $1', 'ZX%'),
          ilike: (col:string, pat:string) => page(ident(col)+' ilike $1', pat),
        };
      }};
    }};
    const coverage = ['US','CN'].map(market => ({issuer_id:id,market} as CoverageRow));
    const read = async (mode:string) => {
      vi.stubEnv('ENTITY_MASTER_READ', mode);
      tables.clear();
      expect(await issuerIdsByPrefix(sb, 'ZX', today)).toEqual([id]);
      expect(tables.has(mode === 'legacy' ? 'issuer_securities' : 'entity_master_securities')).toBe(true);
      tables.clear();
      const lites = await loadDirectoryLites(sb, [id]);
      expect(tables.has(mode === 'legacy' ? 'issuer_securities' : 'entity_master_securities')).toBe(true);
      return [coverage, ...coverage.map(row => [row])].map(rows => toDirectoryRows(rows,lites,today));
    };
    const legacy = await read('legacy');
    expect(legacy[0].map(r => r.tickers)).toEqual([['ZXEQ','ZXADR'],['681001.SH']]);
    expect(await read('ontology')).toEqual(legacy);
  });
});
