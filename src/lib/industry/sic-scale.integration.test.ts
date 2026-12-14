// Private PG17 database. Fixture generation is outside the per-RPC budget.
import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {freshMigratedDatabase} from '../documents/fresh-db';
import {pgFactsBatchReader} from '../facts/read-batch';
import {FORMULA_VERSION} from '../facts/derive';
import {AGG_CONCEPTS_US,CONFIG_HASH_US,METHOD_VERSION_US,expectedGridUs,usBuckets,usEnvelopeWindow} from './method-us';
import {ENVELOPE_BATCH_US} from './run-aggregation-us';

// SIC_SCALE_BENCH=1 npm run test:db
it.skipIf(process.env.SIC_SCALE_BENCH!=='1'||!process.env.S4_TEST_STATE)('benchmarks SIC reads and atomic activation against the 8s API limit',async()=>{
 const {adminUrl}=JSON.parse(readFileSync(process.env.S4_TEST_STATE!,'utf8'));
 const {pool,drop}=await freshMigratedDatabase(adminUrl);
 const asOf='2026-04-01',codes=Array.from({length:440},(_,i)=>String(1100+i));
 const grid={...expectedGridUs(codes,asOf),period_ends:usBuckets(asOf,40)};
 const timings:{step:string;slice:string;ms:number}[]=[];
 try{
  const batch=(await pool.query("insert into ingest_batches(batch_id,producer,dataset) values(gen_random_uuid(),'industry-test','industry.agg.sic') returning batch_id")).rows[0].batch_id;
  await pool.query(`create table synthetic as select i,gen_random_uuid() issuer_id,gen_random_uuid() run_id,
   (1100+(i-1)%440)::text code from generate_series(1,820) i`);
  await pool.query(`insert into issuers(issuer_id,canonical_name_en) select issuer_id,'Fictional Orbit '||i from synthetic`);
  await pool.query(`insert into industry_classifications(scheme,version,code,level,name_en)
   select 'sic','sec-current',code,1,'Orbit '||code from unnest($1::text[]) code on conflict do nothing`,[codes]);
  await pool.query(`insert into issuer_industry_memberships(issuer_id,scheme,version,level,code,valid_from,available_date,source,batch_id)
   select issuer_id,'sic','sec-current',1,code,$1,$1,'test',$2 from synthetic`,[asOf,batch]);
  await pool.query(`insert into fact_sync_runs(run_id,issuer_id,market,batch_id,mapping_gen,status,published_at)
   select run_id,issuer_id,'US',$1,1,'published',now() from synthetic`,[batch]);
  await pool.query(`insert into filings(filing_id,issuer_id,market,source,origin,form_type,period_end,available_date,source_ref,mapping_gen,run_id)
   select gen_random_uuid(),issuer_id,'US','edgar','sec','10-K',pe,pe+45,'orbit-'||i||pe,1,run_id
   from synthetic cross join unnest($1::date[]) pe`,[grid.period_ends]);
  for(const pe of grid.period_ends){
   await pool.query(`insert into financial_facts(fact_id,issuer_id,market,filing_id,run_id,concept,source_concept,statement,
    period_start,period_end,duration,value,unit,available_date,mapping_gen,mapping_version,raw_hash)
    select gen_random_uuid(),issuer_id,'US',filing_id,run_id,coalesce(($2::text[])[n],'orbit_'||n),'orbit_'||n,'IS',
    date_trunc('year',period_end)::date,period_end,'12M',100+n,'USD',available_date,1,'test','test'
    from filings join synthetic using(issuer_id,run_id) cross join generate_series(1,34) n where period_end=$1`,[pe,AGG_CONCEPTS_US]);
  }
  expect((await pool.query("update financial_facts set status='ok' where status='staged'")).rowCount).toBe(820*40*34);
  await pool.query('analyze financial_facts; analyze filings; analyze issuer_industry_memberships');
  const ids:string[]=(await pool.query('select issuer_id from synthetic order by issuer_id')).rows.map(r=>r.issuer_id);
  const reader=pgFactsBatchReader(pool);
  for(let i=0;i<ids.length;i+=ENVELOPE_BATCH_US){
   const slice=ids.slice(i,i+ENVELOPE_BATCH_US);
   for(const sliced of [true,false]){
    const start=performance.now();
    const env=await reader.readFactsBatch(slice,'US',{
     concepts:AGG_CONCEPTS_US,asOf,history:false,...(sliced?{...usEnvelopeWindow(grid.period_ends),durations:['12M']}:{})});
    timings.push({step:sliced?'read_facts_batch_slice':'read_facts_batch',slice:`${i+1}-${i+slice.length}`,ms:performance.now()-start});
    for(const id of slice)expect(env.get(id)?.rows).toHaveLength(120);
   }
  }
  const run=(await pool.query("select create_industry_metric_run($1)->>'run_id' id",[{scheme:'sic',version:'sec-current',level:1,
   facts_as_of:asOf,knowledge_date:asOf,history_class:'reconstruction',method_version:METHOD_VERSION_US,config_hash:CONFIG_HASH_US,
   formula_version:FORMULA_VERSION,code_version:'test',expected_grid:grid,fingerprint_at:new Date(),batch_id:batch}])).rows[0].id;
  // Include populated manifest indexes in the cost of stamping every row.
  await pool.query(`create table synthetic_cells as
   select code,pe,n,encode(sha256(convert_to(code||':'||pe,'UTF8')),'hex') h
   from (select code,count(*)::int n from synthetic group by code) c cross join unnest($1::date[]) pe`,[grid.period_ends]);
  await pool.query(`insert into industry_manifests(manifest_hash,kind,byte_length,object_path)
   select h,'aggregate',100,'sha256/'||h||'/'||gen_random_uuid()||'.json.gz' from synthetic_cells`);
  await pool.query(`insert into industry_metrics(run_id,code,metric,period_start,period_end,duration,status,value,unit,n_members,n_with_data,n_unresolved,manifest_hash)
   select $1,code,m,case when m='member_count' then pe else date_trunc('year',pe)::date end,pe,
    case when m='member_count' then 'INSTANT' else '12M' end,'ok',n,
    case when m='member_count' then 'count' when m like '%sum' then 'USD' else 'ratio' end,n,n,0,h
   from synthetic_cells cross join unnest($2::text[]) m`,[run,grid.metrics]);
  await pool.query(`insert into industry_run_dependencies(run_kind,run_id,cell_key,issuer_id,state_rev)
   select 'aggregate',$1,code||':'||pe,issuer_id,1 from synthetic cross join unnest($2::text[]) pe`,[run,grid.period_ends]);
  await pool.query('analyze industry_metrics; analyze industry_run_dependencies');
  // A same-size substitution must fail membership equality even when all counts match.
  const key=`${codes[0]}:${grid.period_ends[0]}`;
  const swap=(a:number,b:number)=>pool.query(`update industry_run_dependencies set issuer_id=(select issuer_id from synthetic where i=$1)
   where run_id=$2 and cell_key=$3 and issuer_id=(select issuer_id from synthetic where i=$4)`,[b,run,key,a]);
  expect((await swap(1,2)).rowCount).toBe(1);
  await expect(pool.query('select activate_industry_metric_run($1)',[run])).rejects.toThrow('dependencies_incomplete');
  await swap(2,1);
  // ANALYZE performs the real activation once. Use PostgreSQL's execution time for this step.
  const plan=await pool.query('EXPLAIN (ANALYZE, FORMAT JSON) SELECT activate_industry_metric_run($1)',[run]);
  timings.push({step:'activate_industry_metric_run',slice:'all',ms:plan.rows[0]['QUERY PLAN'][0]['Execution Time']});
  console.log('SIC timings in ms (reads: client elapsed, activation: PostgreSQL Execution Time)');
  console.table(timings);
  for(const {step,slice,ms} of timings){
   if(ms>4000)console.warn(`WARNING: ${step} slice ${slice} took ${ms} ms (>4000 ms)`);
   expect.soft(ms,`${step} slice ${slice}`).toBeLessThan(8000);
  }
  expect((await pool.query(`select count(*)::int n from industry_metrics join industry_metric_runs using(run_id)
   where run_id=$1 and industry_metric_runs.status='active' and updated_at=activated_at`,[run])).rows[0].n).toBe(440*40*grid.metrics.length);
 }finally{await drop();}
},300000);
