import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import { expect, it } from 'vitest';
import { parseListings, secSnapshot } from './sources/sec-universes';

const dbTest = it.skipIf(!process.env.S4_TEST_STATE);
async function transaction(check: (client: Client) => Promise<void>) {
  const { adminUrl } = JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8'));
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try {
    await client.query('begin');
    await check(client);
  } finally {
    await client.query('rollback');
    await client.end();
  }
}

dbTest('commits a synthetic SEC snapshot, preserves displaced rows and enforces caller RLS', () => transaction(async c => {
  const run = randomUUID();
  const snapshot = secSnapshot('us_sec_listed', parseListings(JSON.stringify({
    fields: ['cik', 'name', 'exchange', 'ticker'], data: [[9333333, 'Synthetic One', 'NYSE', 'ZZPHS']],
  }), '2026-10-01'), '2026-10-01');
  await c.query(`insert into public.stocks_universe(ticker,name,market,source,last_price)
    values ('ZZPHS','Restricted One','US','nasdaq',17),('ZZPHT','Restricted Two','US','nasdaq',18);
    insert into public.security_aliases(alias,ticker,alias_type,source) values
    ('zzphs','ZZPHS','symbol','nasdaq'),('hiddenword','ZZPHS','name','nasdaq');
    insert into public.security_universe_memberships(ticker,universe,as_of_date,source)
    values ('ZZPHS','nasdaq_top500',current_date,'nasdaq')`);
  await c.query("insert into public.security_sync_runs(id,scope,source,status) values($1,$2,$3,'staged')",
    [run, snapshot.scope, snapshot.source]);
  for (const [kind, rows] of [['security', snapshot.securities], ['alias', snapshot.aliases], ['membership', snapshot.memberships]] as const) {
    for (const row of rows) await c.query('insert into public.security_sync_staging(run_id,record_kind,natural_key,normalized_payload) values($1,$2,$3,$4)',
      [run, kind, randomUUID(), row]);
  }
  await c.query('select public.commit_security_sync($1)', [run]);
  expect((await c.query("select * from public.security_source_history where ticker='ZZPHS'")).rowCount).toBe(2);
  const admin = randomUUID();
  await c.query('insert into auth.users(id,email) values($1,$2)', [admin, admin + '@example.invalid']);
  await c.query("update public.profiles set role='admin' where id=$1", [admin]);
  for (const [role, sub, aal] of [
    ['anon', '', ''],
    ['authenticated', randomUUID(), 'aal2'],
    ['authenticated', admin, 'aal1'],
    ['authenticated', admin, 'aal2'],
  ]) {
    await c.query('set local role ' + role);
    await c.query("select set_config('request.jwt.claim.sub',$1,true)", [sub]);
    await c.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ aal })]);
    const visible = sub === admin && aal === 'aal2';
    const result = await c.query("select ticker,last_price from public.stocks_universe where ticker in ('ZZPHS','ZZPHT') order by ticker");
    expect(result.rowCount).toBe(visible ? 2 : 1);
    expect(result.rows[0]).toEqual({ ticker: 'ZZPHS', last_price: null });
    expect((await c.query("select * from public.security_universe_memberships where ticker='ZZPHS'")).rowCount).toBe(visible ? 2 : 1);
    expect((await c.query("select * from public.search_securities('hiddenword',10) where t='ZZPHS' and match_kind='exact_alias'")).rowCount).toBe(visible ? 1 : 0);
    expect((await c.query("select * from public.search_securities('ZZPHS',10) where t='ZZPHS'")).rowCount).toBe(1);
    await c.query('reset role');
  }
}));

dbTest('ranks latest available published SEC annual revenue before limiting', () => transaction(async c => {
  for (const [cik, amounts] of [['9111111', [90, 40]], ['9111112', [60, 50]]] as const) {
    const id = randomUUID();
    await c.query("insert into public.issuers(issuer_id,canonical_name_en,cik) values($1,'Synthetic',$2)", [id, cik]);
    await c.query("insert into public.ingest_batches(batch_id,producer,dataset) values($1,'ts-fred','macro.fred')", [id]);
    await c.query("update public.ingest_batches set status='success',finished_at=now() where batch_id=$1", [id]);
    await c.query(`insert into public.fact_sync_runs(run_id,issuer_id,market,batch_id,mapping_gen,status,published_at)
      values($1,$1,'US',$1,1,'published',now())`, [id]);
    await c.query(`insert into public.filings(filing_id,issuer_id,market,source,origin,form_type,available_date,source_ref,mapping_gen,run_id)
      values($1,$1,'US','edgar','sec','10-K','2026-02-15',$2,1,$1)`, [id, id]);
    for (const [i, amount] of amounts.entries()) {
      const year = 2024 + i;
      await c.query(`insert into public.financial_facts(fact_id,issuer_id,market,filing_id,run_id,concept,source_concept,statement,
        period_start,period_end,duration,value,unit,available_date,mapping_gen,mapping_version,status,raw_hash)
        values($1,$2,'US',$2,$2,'revenue','Revenues','IS',$3,$4,'12M',$5,'USD','2026-02-15',1,'test','staged',$6)`,
      [randomUUID(), id, year + '-01-01', year + '-12-31', amount, randomUUID()]);
    }
    await c.query("update public.financial_facts set status='ok' where issuer_id=$1", [id]);
  }
  await c.query('set local role service_role');
  const leaders = async (date: string) => (await c.query("select cik from public.sec_revenue_leaders(array['9111111','9111112'],$1) order by rank_no", [date])).rows;
  expect(await leaders('2026-02-14')).toEqual([]);
  expect(await leaders('2026-02-15')).toEqual([{ cik: '9111112' }, { cik: '9111111' }]);
}));
