import {randomBytes, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Client} from 'pg';
import {expect, it} from 'vitest';
import {SOURCE_CATALOG} from './catalog';
import type {SourceAudienceRow} from './audience-db';

const keys = {
  filings:'filing_id', financial_facts:'fact_id', financial_metrics:'issuer_id',
  company_fact_evidence:'fact_id', issuer_events:'filing_id',
  macro_series:'id', macro_evidence_objects:'sha256', macro_retrievals:'retrieval_id',
  macro_observations:'observation_id', macro_snapshots:'snapshot_id',
};

async function seed(c:Client, source:'edgar'|'tushare') {
  const market = source==='edgar'?'US':'CN';
  const adapter = market==='US'?'fred_csv':'akshare';
  const id = randomUUID(), hash = randomBytes(32).toString('hex');
  const series = 'AUD_'+hash.slice(0,16).toUpperCase();
  const catalog = 'macro-catalog/'+hash.slice(0,12);
  // Reuse one UUID across independent primary keys so counts need no joins.
  await c.query("insert into public.issuers(issuer_id,canonical_name_en) values($1,'Audience fixture')",[id]);
  await c.query("insert into public.ingest_batches(batch_id,producer,dataset) values($1,'ts-fred','macro.fred')",[id]);
  await c.query("update public.ingest_batches set status='success',finished_at=now() where batch_id=$1",[id]);
  await c.query(`insert into public.fact_sync_runs(run_id,issuer_id,market,batch_id,mapping_gen,status,published_at)
    values($1,$1,$2,$1,1,'published',now())`,[id,market]);
  await c.query(`insert into public.filings(filing_id,issuer_id,market,source,origin,form_type,available_date,source_ref,mapping_gen,run_id)
    values($1,$1,$2,$3,$4,'annual','2025-01-01',$5,1,$1)`,[id,market,source,market==='US'?'sec':'sse',hash]);
  await c.query(`insert into public.financial_facts(fact_id,issuer_id,market,filing_id,run_id,concept,source_concept,statement,
    period_end,duration,value,unit,available_date,mapping_gen,mapping_version,status,raw_hash)
    values($1,$1,$2,$1,$1,'assets','Assets','BS','2024-12-31','INSTANT',1,'USD','2025-01-01',1,'test','staged',$3)`,[id,market,hash]);
  await c.query("update public.financial_facts set status='ok' where fact_id=$1",[id]);
  await c.query(`insert into public.financial_metrics(issuer_id,market,metric,period_start,period_end,duration,value,unit,input_unit,
    basis,formula_version,inputs,based_on_rev,based_on_lineage,as_of)
    values($1,$2,'test','2024-01-01','2024-12-31','12M',1,'pure','USD','us_standard','test',$3,1,$4,'2025-01-01')`,
    [id,market,JSON.stringify([{fact_id:id,filing_id:id}]),JSON.stringify([{issuer_id:id,state_rev:1}])]);
  await c.query(`insert into public.company_fact_evidence(fact_id,issuer_id,market,raw_hash,snapshot_sha256,snapshot_path,
    hash_locator,json_pointer,source,index_version) values($1,$1,$2,$3,$3,'test','test','/test',$4,'test')`,[id,market,hash,source]);
  await c.query(`insert into public.issuer_events(event_id,issuer_id,market,kind,natural_key,occurred_on,filing_id,payload,
    payload_hash,based_on_rev,rebuild_id,rebuild_batch_id) values($2,$1,$3,'filing_published','test',current_date,$1,'{}',$2,1,$1,$1)`,[id,hash,market]);
  await c.query("insert into public.macro_catalog_versions(catalog_version,catalog,rules_version) values($1,'[]','test')",[catalog]);
  await c.query(`insert into public.macro_series(id,region,role,name,unit,native_frequency,period,adjustment,status,source,
    revision_policy,weight,change_kind,definition_version,catalog_version)
    values($1,$2,'indicator','{}','pct','monthly','month','na','active',$3,'immutable',1,'pp',1,$4)`,[series,market,{adapter},catalog]);
  await c.query(`insert into public.macro_evidence_objects(sha256,object_path,adapter,content_type,byte_length)
    values($1,$2,$3,'text/csv',1)`,[hash,adapter+'/'+hash+'.csv',adapter]);
  await c.query(`insert into public.macro_retrievals(retrieval_id,sha256,fetch_url,fetch_host,http_status,fetched_at,batch_id)
    values($1,$2,'https://example.test/data','example.test',200,now(),$1)`,[id,hash]);
  await c.query(`insert into public.macro_observations(observation_id,series_id,period_end,value,value_text,version,available_at,
    status,retrieval_id,locator,code_version,batch_id) values($1,$2,current_date,1,'1',1,now(),'ok',$1,'{"kind":"csv_row"}','test',$1)`,[id,series]);
  await c.query(`insert into public.macro_snapshots(snapshot_id,region,as_of,revision,methodology_version,catalog_version,
    observation_ids,catalog_counts,status) values($1,$2,current_date,$3,'test',$4,array[$1::uuid],'{}','superseded')`,
    [id,market,parseInt(hash.slice(0,12),16),catalog]);
  return {id,hash,series,source,adapter};
}

it.skipIf(!process.env.S4_TEST_STATE)('enforces source visibility on ten tables and both RPC projections',async()=>{
  const {adminUrl}=JSON.parse(readFileSync(process.env.S4_TEST_STATE!,'utf8'));
  const c=new Client({connectionString:adminUrl});
  await c.connect();
  try {
    await c.query('begin');
    const user=randomUUID(), admin=randomUUID();
    for(const id of [user,admin]) {
      await c.query('insert into auth.users(id,email) values($1,$2)',[id,id+'@example.test']);
    }
    await c.query("update public.profiles set role='admin' where id=$1",[admin]);
    await c.query('set local role service_role');
    const seedRows=(await c.query<SourceAudienceRow>('select * from public.source_audience order by source collate "C"')).rows;
    expect(seedRows).toEqual(SOURCE_CATALOG.flatMap(s=>[s.id,...s.aliases].map(source=>({source,audience:s.audience})))
      .sort((a,b)=>a.source<b.source?-1:1));
    await c.query('reset role');
    // Neither adapter permitted by the evidence CHECK is public in the shipped catalog.
    await c.query("update public.source_audience set audience='public' where source='fred_csv'");
    await c.query("insert into public.source_audience values('test_session','signed_in')");
    const open=await seed(c,'edgar'), closed=await seed(c,'tushare');
    // Mixed and missing inputs must not be authorized by their first visible member.
    await c.query(`insert into public.financial_metrics(issuer_id,market,metric,period_start,period_end,duration,value,unit,
      input_unit,basis,formula_version,inputs,based_on_rev,based_on_lineage,as_of)
      select issuer_id,market,x.metric,period_start,period_end,duration,value,unit,input_unit,basis,formula_version,
        x.inputs,based_on_rev,based_on_lineage,as_of from public.financial_metrics m
      cross join lateral (values ('mixed',m.inputs || jsonb_build_array(jsonb_build_object('filing_id',$2::uuid))),
        ('empty','[]'::jsonb),('missing','[{}]'::jsonb),
        ('orphan',jsonb_build_array(jsonb_build_object('filing_id',gen_random_uuid()))),('invalid','[{"filing_id":"unknown"}]'::jsonb)) x(metric,inputs)
      where m.issuer_id=$1`,[open.id,closed.id]);
    const mixed=randomUUID(),empty=randomUUID();
    await c.query(`insert into public.macro_snapshots(snapshot_id,region,as_of,revision,methodology_version,catalog_version,
      observation_ids,history_ids,catalog_counts,status,failure_reason)
      select x.id,region,as_of,revision,methodology_version,catalog_version,x.obs,x.history,catalog_counts,'failed','fixture'
      from public.macro_snapshots m cross join lateral (values
        ($2::uuid,m.observation_ids,array[$4::uuid]),($3::uuid,'{}'::uuid[],'{}'::uuid[])) x(id,obs,history)
      where m.snapshot_id=$1`,[open.id,mixed,empty,closed.id]);
    for(const [role,sub,all] of [['anon','',false],['authenticated',user,false],['authenticated',admin,true],['service_role','',true]] as const){
      await c.query(`set local role ${role}`);
      await c.query("select set_config('request.jwt.claim.sub',$1,true)",[sub]);
      await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({aal:'aal1'})]);
      if (role === 'authenticated') expect((await c.query('select public.source_is_admin() as ok')).rows[0].ok).toBe(false);
      await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({aal:'aal2'})]);
      if(role!=='service_role'){
        expect((await c.query(`select public.may_serve_source('test_session') signed,
          public.may_serve_source('unknown') missing,public.may_serve_source(null) absent,
          has_table_privilege(current_user,'public.source_audience','SELECT') readable`)).rows[0])
          .toEqual({signed:!!sub,missing:all,absent:all,readable:false});
      }
      const extra=await c.query(`select
        (select count(*)::int from public.financial_metrics where issuer_id=$1 and metric<>'test') metrics,
        (select count(*)::int from public.macro_snapshots where snapshot_id in ($2,$3)) snapshots`,[open.id,mixed,empty]);
      expect(extra.rows[0]).toEqual({metrics:all?5:0,snapshots:all?2:0});
      for(const fixture of [open,closed]){
        const expected=all||fixture===open?1:0;
        for(const [table,key] of Object.entries(keys)){
          if(role!=='service_role' && (table==='issuer_events'||table==='company_fact_evidence')){
            expect((await c.query("select has_any_column_privilege(current_user,$1,'SELECT') readable",['public.'+table])).rows[0].readable).toBe(false);
            continue;
          }
          const value=key==='id'?fixture.series:key==='sha256'?fixture.hash:fixture.id;
          const specific=table==='financial_metrics'?" and metric='test'":'';
          const result=await c.query(`select count(*)::int n from public.${table} where ${key}=$1${specific}`,[value]);
          expect(result.rows[0].n,[role,sub,table,fixture.source,fixture.adapter].join(' ')).toBe(expected);
        }
        const rpc=await c.query(`select public.company_fact_evidence(array[$1::uuid]) evidence,
          public.macro_strategy_histories(array[$2::text],now()) histories`,[fixture.id,fixture.series]);
        expect(Object.keys(rpc.rows[0].evidence)).toHaveLength(expected);
        expect(rpc.rows[0].histories[0].raw_count).toBe(expected);
        expect(rpc.rows[0].histories[0].rows).toHaveLength(expected);
      }
      if(role==='anon'){
        await c.query('set local enable_seqscan=off');
        const plan=await c.query(`explain (format json) select * from public.financial_facts
          where issuer_id=$1 and market='US' and concept='assets'`,[open.id]);
        expect(JSON.stringify(plan.rows)).toMatch(/Index (Only )?Scan/);
      }
      await c.query('reset role');
    }
  } finally {
    await c.query('rollback');
    await c.end();
  }
},30000);

it.skipIf(!process.env.S4_TEST_STATE)('bounds anonymous scans and plans caller checks once',async()=>{
  const {adminUrl}=JSON.parse(readFileSync(process.env.S4_TEST_STATE!,'utf8'));
  const c=new Client({connectionString:adminUrl});
  await c.connect();
  try {
    await c.query('begin');
    const {id,series}=await seed(c,'edgar');
    await c.query("update public.source_audience set audience='public' where source='fred_csv'");
    await c.query(`insert into public.macro_observations(observation_id,series_id,period_end,value,value_text,version,available_at,
      status,retrieval_id,locator,derived_from,transform,code_version,batch_id)
      select gen_random_uuid(),$2,current_date-i,1,'1',1,now(),'ok',
        case when i%2=0 then $1::uuid end,case when i%2=0 then '{"kind":"csv_row"}'::jsonb end,
        case when i%2=1 then array[$1::uuid] end,case when i%2=1 then 'test' end,'test',$1
      from generate_series(1,30000) i`,[id,series]);
    await c.query(`insert into public.financial_facts(fact_id,issuer_id,market,filing_id,run_id,concept,source_concept,statement,
      period_end,duration,value,unit,available_date,mapping_gen,mapping_version,status,raw_hash)
      select gen_random_uuid(),issuer_id,market,filing_id,run_id,concept,source_concept,statement,
        period_end-i,duration,value,unit,available_date,mapping_gen,mapping_version,'staged',raw_hash
      from public.financial_facts cross join generate_series(1,25000) i where fact_id=$1`,[id]);
    await c.query("update public.financial_facts set status='ok' where issuer_id=$1 and status='staged'",[id]);
    await c.query(`insert into public.financial_metrics(issuer_id,market,metric,period_start,period_end,duration,value,unit,
      input_unit,basis,formula_version,inputs,based_on_rev,based_on_lineage,as_of)
      select issuer_id,market,'scan_'||i,period_start,period_end,duration,value,unit,input_unit,basis,formula_version,
        inputs,based_on_rev,based_on_lineage,as_of from public.financial_metrics cross join generate_series(1,25000) i
      where issuer_id=$1 and metric='test'`,[id]);
    await c.query('set local role anon');
    for(const table of Object.keys(keys)){
      if(table==='company_fact_evidence'||table==='issuer_events'){
        await c.query('savepoint denied');
        await expect(c.query(`select * from public.${table}`)).rejects.toMatchObject({code:'42501'});
        await c.query('rollback to savepoint denied');
        continue;
      }
      const sql=`select count(*) from public.${table} x where strpos(x::text,$1)>0`;
      const plan=JSON.stringify((await c.query('explain (verbose,format json) '+sql,[id])).rows);
      expect(plan,table).toContain('InitPlan');
      expect(plan,table).not.toContain('may_serve_source(');
      const start=performance.now();
      const result=await c.query(sql,[id]);
      expect(performance.now()-start,table).toBeLessThan(5000);
      if(table==='financial_metrics')expect(Number(result.rows[0].count)).toBe(25001);
    }
    expect((await c.query('select count(*)::int n from public.macro_observations where series_id=$1',[series])).rows[0].n).toBe(30001);
  } finally {
    await c.query('rollback');
    await c.end();
  }
},120000);
