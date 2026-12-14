import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {PoolClient} from 'pg';
import {afterAll,afterEach,beforeAll,beforeEach,describe,expect,it} from 'vitest';
import {freshMigratedDatabase,type FreshDatabase} from '../../documents/fresh-db';
import {selectors,type SelectorRow} from './selectors';

describe.skipIf(!process.env.S4_TEST_STATE)('transactional dispositions',()=>{
 let db:FreshDatabase,c:PoolClient;
 const actor=randomUUID(),batch=randomUUID(),issuer=randomUUID(),run=randomUUID(),filing=randomUUID();
 const query=async(sql:string,...args:unknown[])=>(await c.query(sql,args)).rows;
 const one=async(sql:string,...args:unknown[])=>(await query(sql,...args))[0].v;
 beforeAll(async()=>{db=await freshMigratedDatabase(JSON.parse(readFileSync(process.env.S4_TEST_STATE!,'utf8')).adminUrl);},60000);
 afterAll(async()=>{await db?.drop();});
 beforeEach(async()=>{
  c=await db.pool.connect();await query('begin');
  await query("insert into ingest_batches(batch_id,producer,dataset) values($1,'fixture','facts.us')",batch);
  await query("insert into issuers(issuer_id,canonical_name_en) values($1,'Moonfern Widgets')",issuer);
  await query("insert into fact_sync_scope(issuer_id,market,fetch_key) values($1,'US','0000000777')",issuer);
  await query("insert into fact_sync_runs(run_id,issuer_id,market,batch_id,mapping_gen,status,published_at) values($1,$2,'US',$3,1,'published',now())",run,issuer,batch);
  await query(`insert into filings(filing_id,issuer_id,market,source,origin,form_type,period_end,available_date,source_ref,run_id,mapping_gen,url)
   values($1,$2,'US','edgar','sec','10-K','2024-12-31','2025-02-01','invented',$3,1,'https://example.invalid/report')`,filing,issuer,run);
 });
 afterEach(async()=>{await c.query('rollback');c.release();});
 const park=async(reason:string,payload:object,key=randomUUID() as string,dataset='facts.us')=>{
  await query(`insert into dq_quarantine(id,dataset,table_name,natural_key,reason_code,payload,batch_id)
   values(gen_random_uuid(),$1,$2,$3,$4,$5,$6)`,dataset,dataset.startsWith('vendor.')?'vendor_retrievals':'financial_facts',key,reason,payload,batch);
 };
 const seed=async(n:number)=>{
  for(let i=0;i<n;i++){
   const id=randomUUID();
   await query(`insert into financial_facts(fact_id,issuer_id,market,filing_id,run_id,concept,source_concept,statement,period_start,period_end,duration,value,unit,available_date,mapping_gen,mapping_version,raw_hash)
    values($1,$2,'US',$3,$4,$5,'us-gaap:Revenues','IS','2024-01-01','2024-12-31','12M',19,'USD','2025-02-01',1,'fixture','fixture')`,id,issuer,filing,run,id);
   await query("update financial_facts set status='quarantined' where fact_id=$1",id);
   await park('identity_gp',{key:{issuer_id:issuer,filing_id:filing,market:'US'},fact_ids:[id],run_id:run});
  }
 };
 const preview=(action='accept',reason_code='identity_gp')=>one('select dq_preview_disposition($1,$2) v',{dataset:'facts.us',reason_code,action,selector_id:'all_open_for_reason',rationale:'fixture'},actor);
 const decide=(id:string,op='approve')=>one('select dq_decide_disposition($1,$2,$3) v',id,op,actor);
 it('previews, promotes exactly ten once and restores the batch',async()=>{
  await seed(10);
  const p=await preview();
  expect(p).toMatchObject({preview_count:10,issuers:1});
  expect(await one("select dq_disposition_stats(now()+interval '15 days') v")).toMatchObject([{open:10,issuers:1,over_14d:10,approved:false}]);
  expect(p.samples).toHaveLength(5);expect(p.samples[0].original_url).toBe('https://example.invalid/report');
  await decide(p.rule_id);
  expect(await one("select count(*)::int v from dq_quarantine where status='resolved_accept' and resolution_kind='rule' and disposition_rule_id=$1",p.rule_id)).toBe(10);
  expect(await one("select count(*)::int v from financial_facts where status='ok'")).toBe(10);
  expect(await one('select applied_count v from dq_disposition_rules where rule_id=$1',p.rule_id)).toBe(10);
  await query('savepoint retry');
  await expect(one('select dq_apply_disposition($1,10,$2) v',p.rule_id,actor)).rejects.toThrow('not_applicable');
  await query('rollback to retry');await decide(p.rule_id,'revoke');
  expect(await one("select count(*)::int v from dq_quarantine where status='open' and resolved_by is null and disposition_rule_id is null and resolution_kind is null")).toBe(10);
  expect(await one("select count(*)::int v from financial_facts where status='quarantined'")).toBe(10);
 });
 it('rejects drafts and rolls back approval on 10 → 13 drift',async()=>{
  await seed(10);const p=await preview();
  await query('savepoint draft');
  await expect(one('select dq_apply_disposition($1,10,$2) v',p.rule_id,actor)).rejects.toThrow('not_applicable');
  await query('rollback to draft');await seed(3);await query('savepoint drift');
  await expect(decide(p.rule_id)).rejects.toThrow('preview_drift');
  await query('rollback to drift');
  expect(await one("select count(*)::int v from dq_quarantine where status='open'")).toBe(13);
  expect(await one('select status v from dq_disposition_rules')).toBe('draft');
 });
 it('closes only the successful key under an approved policy',async()=>{
  await park('odd_duration',{},'first');await park('odd_duration',{},'other');
  const close=()=>one("select dq_auto_close_on_pass('facts.us','[\"first\"]'::jsonb) v");
  expect(await close()).toBe(0);
  const p=await preview('auto_close_on_pass','odd_duration');await decide(p.rule_id);
  expect(await close()).toBe(1);
  expect(await one("select resolution_kind v from dq_quarantine where natural_key='first'")).toBe('auto');
  expect(await one("select status v from dq_quarantine where natural_key='other'")).toBe('open');
 });
 it('matches TS and SQL on the same rows',async()=>{
  const rows:SelectorRow[]=[
   {dataset:'facts.cn',reason_code:'ambiguous_value',payload:{candidates:[{locator:'x[update_flag=0,row=1]'},{locator:'x[update_flag=1,row=2]'}]}},
   ...['2024-01-01','2024-01-02','2025-02-04','2025-02-05','invalid'].map(period_end=>({dataset:'facts.us',reason_code:'odd_duration',payload:{key:{period_start:'2024-01-01',period_end}}})),
   ...['2023-12-31','2024-12-31'].map(period_end=>({dataset:'facts.us',reason_code:'identity_gp',reportDate:'2024-12-31',payload:{key:{filing_id:filing,period_end}}})),
   {dataset:'vendor.gildata.fixture',reason_code:'parse_failed',payload:{}},
  ].map(r=>({...r,status:'open'}));
  for(const [i,r] of rows.entries())await park(r.reason_code,r.payload,String(i),r.dataset);
  for(const [id,predicate] of Object.entries(selectors)){
   const selected=await query('select natural_key from dq_quarantine q where dq_disposition_matches(q,$1) order by natural_key',id);
   expect(selected.map(x=>x.natural_key)).toEqual(rows.flatMap((r,i)=>predicate(r)?[String(i)]:[]));
  }
 });
 it('matches the US tag-pair matrix on persisted statement rows',async()=>{
  const period_end='2024-12-31',period_start='2024-01-01';
  const tags=['Revenues','RevenueFromContractWithCustomerExcludingAssessedTax','SalesRevenueNet'];
  const costs=['CostOfRevenue','CostOfGoodsAndServicesSold','CostOfGoodsSold'];
  for(const rev of tags)for(const expense of costs){
   const unit='U'+tags.indexOf(rev)+costs.indexOf(expense),revenue='us-gaap:'+rev,cost='us-gaap:'+expense;
   const payload={key:{filing_id:filing,period_start,period_end,unit},fact_ids:[randomUUID(),randomUUID()]};
   for(const [i,concept] of ['revenue','cost_of_revenue'].entries()){
    await query(`insert into financial_facts(fact_id,issuer_id,market,filing_id,run_id,concept,source_concept,statement,period_start,period_end,duration,value,unit,available_date,mapping_gen,mapping_version,raw_hash)
     values($1,$2,'US',$3,$4,$5,$6,'IS',$7,$8,'12M',17,$9,'2025-02-01',1,'fixture','fixture')`,payload.fact_ids[i],issuer,filing,run,concept,i?cost:revenue,period_start,period_end,unit);
   }
   await park('identity_gp',payload,unit);
   const expected=selectors.gp_prior_period_or_mixed_basis({status:'open',dataset:'facts.us',reason_code:'identity_gp',payload,revenue,cost,reportDate:period_end});
   expect(await one("select dq_disposition_matches(q,'gp_prior_period_or_mixed_basis') v from dq_quarantine q where natural_key=$1",unit)).toBe(expected);
  }
 });
 it('matches only a later successful canonical vendor request and closes the historical retrieval key',async()=>{
  const dataset='vendor.gildata.fixture',old=randomUUID(),other=randomUUID(),ok=randomUUID();
  await query('update ingest_batches set dataset=$1 where batch_id=$2',dataset,batch);
  await query("insert into vendor_evidence_objects values(repeat('a',64),'gildata','invented','application/json',1,now())");
  for(const [id,request,outcome,at] of [[old,'moon','parse_failed','2025-01-01'],[other,'fern','ok','2025-01-02'],[ok,'moon','ok','2025-01-03']]){
   await query(`insert into vendor_retrievals(retrieval_id,vendor,product,interface,query_template_id,query_template_version,request_canonical,sha256,http_status,fetched_at,batch_id,attempt,outcome)
    values($1,'gildata','invented','invented','invented',1,$2,repeat('a',64),200,$3,$4,1,$5)`,id,{request},at,batch,outcome);
  }
  await park('parse_failed',{},old,dataset);
  const selector_id='vendor_key_later_succeeded';
  expect(await one('select dq_disposition_matches(q,$1) v from dq_quarantine q',selector_id)).toBe(selectors[selector_id]({dataset,status:'open',reason_code:'parse_failed',payload:{},laterSuccess:true}));
  const p=await one('select dq_preview_disposition($1,$2) v',{dataset,reason_code:'parse_failed',action:'auto_close_on_pass',selector_id,rationale:'fixture'},actor);
  await decide(p.rule_id);
  for(const id of [other,ok])expect(await one('select dq_auto_close_on_pass($1,$2) v',dataset,JSON.stringify([id]))).toBe(id===ok?1:0);
 });
 it('adopts under a revision check and retracts only the adopted fact',async()=>{
  await seed(1);
  const candidate={concept:'revenue',sourceConcept:'us-gaap:Revenues',filingRef:'invented',statement:'IS',periodStart:'2024-01-01',periodEnd:'2024-12-31',
   duration:'12M',consolidation:'consolidated',unit:'USD',rawHash:'invented',value:'73'};
  await park('ambiguous_value',{candidates:[candidate],run_id:run},'moon:1');
  const p=await one('select dq_preview_disposition($1,$2) v',{dataset:'facts.us',reason_code:'ambiguous_value',action:'adopt_candidate',selector_id:'all_open_for_reason',selector_params:{candidate_index:0},rationale:'fixture'},actor);
  const [input]=await one('select dq_adoption_inputs($1) v',p.rule_id);
  await one("select dq_decide_disposition($1,'approve',$2,$3) v",p.rule_id,actor,{[input.id]:{candidate,issuer,rev:0}});
  expect(await one("select status v from financial_facts where concept='revenue'")).toBe('ok');
  await decide(p.rule_id,'revoke');
  expect(await one("select status v from financial_facts where concept='revenue'")).toBe('quarantined');
 });
 it('rolls back prior promotions on a later item refusal',async()=>{
  await seed(2);
  const staged=randomUUID();
  await query("insert into fact_sync_runs(run_id,issuer_id,market,batch_id,mapping_gen) values($1,$2,'US',$3,1)",staged,issuer,batch);
  await query("update dq_quarantine set payload=jsonb_set(payload,'{run_id}',to_jsonb($1::text)) where id=(select id from dq_quarantine order by id desc limit 1)",staged);
  const p=await preview();
  await query('savepoint before_apply');
  await expect(decide(p.rule_id)).rejects.toThrow('run_pending');
  await query('rollback to before_apply');
  expect(await one("select count(*)::int v from financial_facts where status='ok'")).toBe(0);
  expect(await one("select count(*)::int v from dq_quarantine where status='open'")).toBe(2);
 });
 it.each(['anon','authenticated'])('denies %s reads and execution',async role=>{
  expect(await one("select has_table_privilege($1,'dq_disposition_rules','select') v",role)).toBe(false);
  expect(await one("select has_function_privilege($1,'dq_apply_disposition(uuid,integer,uuid)','execute') v",role)).toBe(false);
 });
});
