// src/lib/company/db.test.ts
// memoryCompanyDb against the shared contract; memory-only rules; supabaseCompanyDb wiring over a stub
// client (rpc names/args, chunking, inbox merge across chunks with microsecond cursors, error mapping);
// readSnapshot / memorySnapshotReader (spec §0.1 item 3).
import {randomUUID} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {describe,expect,it} from 'vitest';
import {factInsert,filingInsert} from '../facts/db-contract';
import {memoryFactsDb} from '../facts/memory-facts-db';
import {companyDbContract,coverageInput,filingPublishedOf} from './db-contract';
import {CompanyDbError,companyDbFailureCategory,decodeInboxCursor,encodeCursor,inboxPage,supabaseCompanyDb,toCompanyDbError,tsKey} from './db';
import {memoryCompanyDb} from './memory-company-db';
import {memorySnapshotReader,readSnapshot} from './snapshot-read';

companyDbContract('memoryCompanyDb contract',async()=>{
 const facts=memoryFactsDb();const db=memoryCompanyDb({facts});
 return {db,facts,upsertEvidence:(...a)=>db.upsertEvidence(...a),pruneEvidence:(...a)=>db.pruneEvidence(...a),
  backlogBeside:async own=>({backlog:await db.backlog(),
   otherFailed:db.states().filter(s=>s.last_status==='failed'&&!own.includes(s.issuer_id)).length,
   otherActive:facts.scope().filter(s=>s.state_rev>0&&!own.includes(s.issuer_id)).length}),
  issuer:async(name='ZZ Company')=>{const id=randomUUID();db.registerIssuer(id,name);return id;},
  user:async()=>randomUUID(),
  batch:async(producer='company-digest')=>{const id=randomUUID();db.registerBatch(id,{producer,status:'running',code_version:'test-sha',tool_versions:{node:'test'}});return id;}};
});

/** A published single-filing US stream in memory (state_rev 1). */
async function memoryStream(){
 const facts=memoryFactsDb();const db=memoryCompanyDb({facts});
 const iss=randomUUID();const fb=randomUUID();const b=randomUUID();
 db.registerIssuer(iss,'ZZ Mem');db.registerBatch(fb,{producer:'facts-sync'});db.registerBatch(b);
 await facts.reconcileScope('US',[{issuer_id:iss,reasons:[],priority:1,fetch_key:'k'}]);await facts.claimLease(iss,'US',fb,600);
 const run=await facts.beginRun(iss,'US',fb,1);const f=filingInsert(iss);const g=filingInsert(iss,{availableDate:'2024-05-01',formType:'10-Q',fiscalPeriod:'Q1',periodEnd:'2024-03-31'});
 await facts.stageFilings(run,[f,g]);
 const x=factInsert(iss,f);const y=factInsert(iss,f,{concept:'net_income_parent',value:'7'});
 await facts.stageFacts(run,[x,y]);await facts.publishRun(run,[f.filing_id,g.filing_id]);
 return {facts,db,iss,b,f,g,x,y};
}

describe('memoryCompanyDb specifics',()=>{
 it('validates the whole replace before writing anything (one SQL statement / transaction)',async()=>{
  const {facts,db,iss,b,f}=await memoryStream();
  const good=filingPublishedOf((await facts.filingsOfIssuer(iss,'US',{})).find(r=>r.filing_id===f.filing_id)!,2);
  const a=await db.beginAttempt(iss,'US',new Date());
  await expect(db.replaceDigest(iss,'US',b,a,randomUUID(),1,false,[good,{...good,natural_key:'x'}],coverageInput())).rejects.toMatchObject({code:'invalid_event'});
  expect(db.events()).toEqual([]);expect(db.coverage()).toEqual([]);
  expect(db.states()[0]).toMatchObject({digested_rev:0,last_status:null});
 });
 it('stamps first_seen_at / rebuilt_at with the injected clock; two concurrent identical replaces are both accepted',async()=>{
  const {facts,db,iss,b,f}=await memoryStream();
  const good=filingPublishedOf((await facts.filingsOfIssuer(iss,'US',{})).find(r=>r.filing_id===f.filing_id)!,2);
  db.setNow('2026-11-06T10:00:00.000Z');
  const a=await db.beginAttempt(iss,'US',new Date('2026-11-06T10:00:00.000Z'));
  const [r1,r2]=await Promise.allSettled([db.replaceDigest(iss,'US',b,a,randomUUID(),1,false,[good],coverageInput()),db.replaceDigest(iss,'US',b,a,randomUUID(),1,false,[good],coverageInput())]);
  expect([r1.status,r2.status]).toEqual(['fulfilled','fulfilled']);
  expect(db.events()).toHaveLength(1);
  expect(db.events()[0]).toMatchObject({first_seen_at:'2026-11-06T10:00:00.000Z',rebuilt_at:'2026-11-06T10:00:00.000Z',retired_at:null});
 });
});

type Ops=[string,...unknown[]][];
/** A SupabaseClient stand-in: records rpc calls and the chained query operations of every from(); results come from the handlers. */
function stub(h:{rpc?:(fn:string,args:Record<string,unknown>)=>{data:unknown;error:unknown};from?:(table:string,ops:Ops)=>{data:unknown;error:unknown}}={}){
 const calls:{fn:string;args:Record<string,unknown>}[]=[];const queries:{table:string;ops:Ops}[]=[];
 const client={
  rpc:(fn:string,args:Record<string,unknown>)=>{calls.push({fn,args});return Promise.resolve(h.rpc?.(fn,args)??{data:null,error:null});},
  from:(table:string)=>{
   const ops:Ops=[];queries.push({table,ops});
   const b:object=new Proxy({},{get:(_t,prop)=>prop==='then'
    ?(res:(v:unknown)=>unknown,rej:(e:unknown)=>unknown)=>Promise.resolve(h.from?.(table,ops)??{data:[],error:null}).then(res,rej)
    :(...a:unknown[])=>{ops.push([String(prop),...a]);return b;}});
   return b;
  },
 };
 return {client:client as unknown as SupabaseClient,calls,queries};
}
const rawEvent=(o:Record<string,unknown>)=>({event_id:'e'.repeat(64),issuer_id:randomUUID(),market:'US',kind:'filing_published',natural_key:'k',occurred_on:'2024-02-01',period_end:null,concept:null,filing_id:null,
 payload:{},meta:{},payload_hash:'f'.repeat(64),based_on_rev:1,first_seen_at:'2026-11-06T10:00:00.123456+00:00',payload_changed_at:null,retired_at:null,rebuilt_at:'2026-11-06T10:00:00.123456+00:00',
 rebuild_id:randomUUID(),rebuild_batch_id:randomUUID(),...o});

describe('supabaseCompanyDb wiring',()=>{
 it('chunks 601 evidence rows in order and prunes last',async()=>{
  const input=Array.from({length:601},()=>({fact_id:randomUUID()})) as never;
  const s=stub({rpc:(fn,a)=>({data:fn==='upsert_company_fact_evidence'?{upserted:String((a.p_rows as unknown[]).length)}:{deleted:'7'},error:null})});
  expect(await supabaseCompanyDb(s.client).replaceEvidence('i','US',9,4,input)).toEqual({upserted:601,deleted:7});
  expect(s.calls.map(c=>c.fn)).toEqual([...Array(3).fill('upsert_company_fact_evidence'),'prune_company_fact_evidence']);
  expect(s.calls.slice(0,3).map(c=>(c.args.p_rows as unknown[]).length)).toEqual([250,250,101]);
  expect(s.calls.slice(0,3).flatMap(c=>c.args.p_rows)).toEqual(input);
  for(const c of s.calls)expect(c.args).toMatchObject({p_issuer:'i',p_market:'US',p_attempt_id:9,p_based_on_rev:4});
  expect(s.calls[3].args.p_keep).toEqual((input as {fact_id:string}[]).map(r=>r.fact_id));
 });
 it('stops on the second chunk with the same CompanyDbError and never prunes',async()=>{
  const error=new CompanyDbError('stale_computation');let n=0;
  const s=stub({rpc:()=>({data:{upserted:250},error:++n===2?error:null})});
  await expect(supabaseCompanyDb(s.client).replaceEvidence('i','US',1,1,Array.from({length:601},()=>({fact_id:randomUUID()})) as never)).rejects.toBe(error);
  expect(s.calls.map(c=>c.fn)).toEqual(['upsert_company_fact_evidence','upsert_company_fact_evidence']);
 });
 it('empty evidence only prunes',async()=>{
  const s=stub({rpc:()=>({data:{deleted:3},error:null})});const db=supabaseCompanyDb(s.client);
  expect(await db.replaceEvidence('i','US',1,1,[])).toEqual({upserted:0,deleted:3});
  expect(s.calls).toEqual([{fn:'prune_company_fact_evidence',args:{p_issuer:'i',p_market:'US',p_attempt_id:1,p_based_on_rev:1,p_keep:[]}}]);
 });
 it('cross-chunk duplicates reject before any call',async()=>{
  const s=stub();const db=supabaseCompanyDb(s.client);const rows=Array.from({length:601},()=>({fact_id:randomUUID()}));rows[600]=rows[0];
  await expect(db.replaceEvidence('i','US',1,1,rows as never)).rejects.toMatchObject({code:'invalid_evidence',message:'invalid_evidence: rows: duplicate fact_id'});
  expect(s.calls).toEqual([]);
 });
 it('retains only bounded transport categories outside the original serialized error',async()=>{
  for(const [code,category] of [['57014','query_canceled'],['55P03','lock_unavailable'],['40P01','deadlock'],['40001','serialization_failure'],['23503','constraint_violation'],['PGRST999-private','unknown'],[undefined,'unknown']] as const){
   const raw={code,message:'private URL https://example.test/private',details:'private SQL and fact ID',where:'private backend CONTEXT'};
   const s=stub({rpc:()=>({data:null,error:raw})});
   const e=await supabaseCompanyDb(s.client).replaceEvidence('private-issuer','US',1,1,[]).catch(e=>e);
   expect(e).toBeInstanceOf(CompanyDbError);
   expect(companyDbFailureCategory(e)).toBe(category);
   expect(e.code).toBe('internal');expect(e.message).toBe(raw.message);
   expect(Object.keys(e).sort()).toEqual(['code','name']);
   expect(toCompanyDbError(e)).toBe(e);expect(companyDbFailureCategory(toCompanyDbError(e))).toBe(category);
  }
  expect(companyDbFailureCategory(new Error('57014 statement timeout'))).toBe('unknown');
  expect(companyDbFailureCategory(new CompanyDbError('stale_attempt'))).toBe('stale_attempt');
 });
 it('calls the SQL functions with p_* arguments and normalises numbers',async()=>{
  const s=stub({rpc:fn=>({data:fn==='replace_company_digest'?{upserted:'2',changed:'1',retired:'0',revived:'0'}:fn==='begin_company_digest_attempt'?'7':fn==='company_digest_backlog_detail'?{failedStreams:'3',activeStreams:'200',streams:[]}:
   fn==='company_digest_due'?[{issuerId:'i',market:'US',stateRev:'5',digestedRev:'2'}]:true,error:null})});
  const db=supabaseCompanyDb(s.client);const now=new Date('2026-11-06T00:00:00.000Z');
  expect(await db.beginAttempt('i','US',now)).toBe(7);
  const events=[filingPublishedOf({filing_id:'f',form_type:'10-K',fiscal_year:2023,fiscal_period:'FY',period_end:'2023-12-31',available_date:'2024-02-01',source_ref:'r'} as never,1)];
  expect(await db.replaceDigest('i','US','b',7,'r',5,true,events,coverageInput())).toEqual({upserted:2,changed:1,retired:0,revived:0});
  expect(await db.markDigestFailed('i','US',7,now)).toBe(true);
  expect(await db.backlog()).toEqual({failedStreams:3,activeStreams:200,streams:[]});
  expect(await db.digestDue(now,10)).toEqual([{issuerId:'i',market:'US',stateRev:5,digestedRev:2}]);
  expect(s.calls.map(c=>c.fn)).toEqual(['begin_company_digest_attempt','replace_company_digest','mark_company_digest_failed','company_digest_backlog_detail','company_digest_due']);
  expect(s.calls[1].args).toEqual({p_issuer:'i',p_market:'US',p_batch:'b',p_attempt_id:7,p_rebuild_id:'r',p_based_on_rev:5,p_sweep:true,p_events:events,p_coverage:coverageInput()});
  expect(s.calls[0].args).toEqual({p_issuer:'i',p_market:'US',p_now:'2026-11-06T00:00:00.000Z'});
 });
 it('maps database errors by the first word of the message; detail is kept; the rest is internal',()=>{
  expect(toCompanyDbError({message:'stale_computation',code:'55P03'})).toMatchObject({code:'stale_computation',message:'stale_computation'});
  expect(toCompanyDbError({message:'invalid_event',code:'22023',details:'event: unexpected key'})).toMatchObject({code:'invalid_event',message:'invalid_event: event: unexpected key'});
  expect(toCompanyDbError({message:'invalid_event',code:'22023',detail:'payload: missing key'})).toMatchObject({message:'invalid_event: payload: missing key'});   // node-postgres spelling
  expect(toCompanyDbError({message:'watch_limit',code:'23514',details:'MAX_COMPANY_WATCHES = 200'})).toMatchObject({code:'watch_limit'});
  expect(toCompanyDbError({message:'invalid_attempt',code:'22023'})).toMatchObject({code:'internal',message:'invalid_attempt'});
  expect(toCompanyDbError({message:'insert or update on table violates foreign key constraint',code:'23503'},'invalid_read')).toMatchObject({code:'invalid_read'});
  expect(toCompanyDbError({message:'insert or update on table violates foreign key constraint',code:'23503'})).toMatchObject({code:'internal'});
  const e=new CompanyDbError('watch_limit');expect(toCompanyDbError(e)).toBe(e);
 });
 it('evidenceOf deduplicates and calls company_fact_evidence with at most 100 ids per call',async()=>{
  const s=stub({rpc:(_fn,args)=>({data:Object.fromEntries((args.p_fact_ids as string[]).slice(0,1).map(id=>[id,{fact_id:id,raw_hash:'r',snapshot_sha256:'s',snapshot_path:'p',hash_locator:'l',json_pointer:'/x',field:null,source:'edgar',api:null,url:null,params:null,
   captured_at:'2024-02-02T00:00:00+00:00',http_status:200,page:null,index_version:'company-evidence/1',run_id:'run',code_version:'sha',tool_versions:{},mapping_version:'facts-map/1'}])),error:null})});
  const ids=Array.from({length:150},()=>randomUUID());
  const m=await supabaseCompanyDb(s.client).evidenceOf([...ids,...ids.slice(0,10)]);
  expect(s.calls.map(c=>(c.args.p_fact_ids as string[]).length)).toEqual([100,50]);
  expect(m.size).toBe(2);expect(m.get(ids[0])).toMatchObject({captured_at:'2024-02-02T00:00:00.000Z',http_status:200});
 });
 it('eventsOfIssuers merges per-chunk keyset pages exactly (microseconds) and builds the cursor from the raw timestamp',async()=>{
  const ids=Array.from({length:150},()=>randomUUID());
  const a='a'.repeat(64),bb='b'.repeat(64),f='f'.repeat(64);
  const s=stub({from:(_t,ops)=>{const part=(ops.find(o=>o[0]==='in'&&o[1]==='issuer_id')![2] as string[]);
   return {data:part.length===100?[rawEvent({event_id:a,first_seen_at:'2026-11-06T10:00:00.123457+00:00'})]:[rawEvent({event_id:bb,first_seen_at:'2026-11-06T10:00:00.123457+00:00'}),rawEvent({event_id:f,first_seen_at:'2026-11-06T10:00:00.123456+00:00'})],error:null};}});
  const db=supabaseCompanyDb(s.client);
  const p=await db.eventsOfIssuers(ids,{limit:2});
  expect(p.rows.map(r=>r.event_id)).toEqual([bb,a]);
  expect(decodeInboxCursor(p.nextCursor!)).toEqual(['2026-11-06T10:00:00.123457+00:00',a]);
  expect(s.queries.map(q=>q.ops.find(o=>o[0]==='limit'))).toEqual([['limit',3],['limit',3]]);
  await db.eventsOfIssuers(ids,{limit:2,cursor:p.nextCursor});
  expect(s.queries[2].ops).toContainEqual(['or',`first_seen_at.lt."2026-11-06T10:00:00.123457+00:00",and(first_seen_at.eq."2026-11-06T10:00:00.123457+00:00",event_id.lt.${a})`]);
  expect(s.queries[2].ops).toContainEqual(['is','retired_at',null]);
 });
 it('markRead upserts receipts ignoring duplicates; an unwatched issuer (23503) is invalid_read',async()=>{
  const ok=stub({from:(_t,ops)=>({data:(ops.find(o=>o[0]==='upsert')![1] as unknown[]).map(()=>({event_id:'x'})),error:null})});
  const id='c'.repeat(64);
  expect(await supabaseCompanyDb(ok.client).markRead('u','i',[id,id])).toEqual({inserted:1});
  expect(ok.queries[0].ops[0]).toEqual(['upsert',[{user_id:'u',issuer_id:'i',event_id:id}],{onConflict:'user_id,event_id',ignoreDuplicates:true}]);
  const fk=stub({from:()=>({data:null,error:{message:'insert or update on table "company_event_reads" violates foreign key constraint',code:'23503'}})});
  await expect(supabaseCompanyDb(fk.client).markRead('u','i',[id])).rejects.toMatchObject({code:'invalid_read'});
  await expect(supabaseCompanyDb(ok.client).markRead('u','i',['nope'])).rejects.toMatchObject({code:'invalid_read'});
 });
});

const hex=(c:string)=>c.repeat(64);
const rawWatch=(o:Record<string,unknown>={})=>({user_id:'u',issuer_id:'i',note:null,muted:false,created_at:'2026-11-06T10:00:00+00:00',updated_at:'2026-11-06T10:00:00+00:00',...o});
describe('supabaseCompanyDb wiring (more)',()=>{
 it('replaceEvidence passes the fence arguments; sweepDue and listCoverage use their functions',async()=>{
  const s=stub({rpc:fn=>({data:fn==='prune_company_fact_evidence'?{deleted:'1'}:fn==='company_sweep_due'?[{issuerId:'i',market:'CN',stateRev:'4',digestedRev:'4'}]:{rows:[],total:'0'},error:null})});
  const db=supabaseCompanyDb(s.client);const now=new Date('2026-11-06T00:00:00.000Z');const older=new Date('2026-11-05T00:00:00.000Z');
  expect(await db.replaceEvidence('i','US',9,4,[])).toEqual({upserted:0,deleted:1});
  expect(await db.sweepDue(older,now,50,'CN')).toEqual([{issuerId:'i',market:'CN',stateRev:4,digestedRev:4}]);
  expect(await db.listCoverage({market:'US',issuerIds:['a']},'name',{offset:20,limit:10})).toEqual({rows:[],total:0});
  expect(await db.listCoverage({},'latest_period_end',{offset:0,limit:5})).toEqual({rows:[],total:0});
  expect(s.calls).toEqual([
   {fn:'prune_company_fact_evidence',args:{p_issuer:'i',p_market:'US',p_attempt_id:9,p_based_on_rev:4,p_keep:[]}},
   {fn:'company_sweep_due',args:{p_older_than:'2026-11-05T00:00:00.000Z',p_now:'2026-11-06T00:00:00.000Z',p_limit:50,p_market:'CN'}},
   {fn:'company_list_coverage',args:{p_market:'US',p_issuer_ids:['a'],p_sort:'name',p_offset:20,p_limit:10}},
   {fn:'company_list_coverage',args:{p_market:null,p_issuer_ids:null,p_sort:'latest_period_end',p_offset:0,p_limit:5}},
  ]);
 });
 it('eventsOfIssuer filters, orders and builds the keyset .or() from the cursor',async()=>{
  const id=hex('a');const s=stub({from:()=>({data:[rawEvent({event_id:hex('b'),occurred_on:'2024-05-01'}),rawEvent({event_id:id,occurred_on:'2024-05-01'})],error:null})});
  const db=supabaseCompanyDb(s.client);
  const p=await db.eventsOfIssuer('i','US',{limit:1,since:'2024-01-01',until:'2024-12-31',kinds:['fact_revised']});
  expect(p.rows).toHaveLength(1);
  expect(p.nextCursor).toBe(encodeCursor(['2024-05-01',hex('b')]));
  const ops=s.queries[0].ops;
  expect(s.queries[0].table).toBe('issuer_events');
  expect(ops).toEqual([['select','*'],['eq','issuer_id','i'],['eq','market','US'],['is','retired_at',null],['gte','occurred_on','2024-01-01'],['lte','occurred_on','2024-12-31'],['in','kind',['fact_revised']],
   ['order','occurred_on',{ascending:false}],['order','event_id'],['limit',2]]);
  await db.eventsOfIssuer('i','US',{limit:1,cursor:p.nextCursor});
  expect(s.queries[1].ops).toContainEqual(['or',`occurred_on.lt.2024-05-01,and(occurred_on.eq.2024-05-01,event_id.gt.${hex('b')})`]);
 });
 it('coverageOf and readEventIds chunk their .in() filters by 100 and deduplicate',async()=>{
  const ids=Array.from({length:150},()=>randomUUID());
  const c=stub();
  await supabaseCompanyDb(c.client).coverageOf([...ids,...ids.slice(0,5)]);
  expect(c.queries.map(q=>[q.table,(q.ops.find(o=>o[0]==='in')![2] as string[]).length])).toEqual([['issuer_coverage',100],['issuer_coverage',50]]);
  const evs=Array.from({length:130},(_,i)=>i.toString(16).padStart(64,'0'));
  const r=stub({from:(_t,ops)=>({data:(ops.find(o=>o[0]==='in')![2] as string[]).slice(0,1).map(event_id=>({event_id})),error:null})});
  const got=await supabaseCompanyDb(r.client).readEventIds('u',evs);
  expect(r.queries.map(q=>[q.table,q.ops.find(o=>o[0]==='eq')!.slice(1),(q.ops.find(o=>o[0]==='in')![2] as string[]).length])).toEqual([['company_event_reads',['user_id','u'],100],['company_event_reads',['user_id','u'],30]]);
  expect([...got].sort()).toEqual([evs[0],evs[100]].sort());
 });
 it('watch methods build the expected query chains (user filter in depth)',async()=>{
  const made=stub({from:()=>({data:[rawWatch()],error:null})});
  expect(await supabaseCompanyDb(made.client).upsertWatch('u','i')).toMatchObject({created:true,row:{user_id:'u',issuer_id:'i',muted:false}});
  expect(made.queries[0]).toEqual({table:'company_watches',ops:[['upsert',{user_id:'u',issuer_id:'i'},{onConflict:'user_id,issuer_id',ignoreDuplicates:true}],['select','*']]});
  const dup=stub({from:(_t,ops)=>({data:ops[0][0]==='upsert'?[]:[rawWatch({note:'n'})],error:null})});
  expect(await supabaseCompanyDb(dup.client).upsertWatch('u','i')).toMatchObject({created:false,row:{note:'n'}});
  expect(dup.queries[1].ops).toEqual([['select','*'],['eq','user_id','u'],['eq','issuer_id','i'],['limit',1]]);
  const none=stub({from:()=>({data:[],error:null})});
  await expect(supabaseCompanyDb(none.client).upsertWatch('u','i')).rejects.toMatchObject({code:'internal'});
  const p=stub({from:()=>({data:[rawWatch({muted:true})],error:null})});
  expect(await supabaseCompanyDb(p.client).patchWatch('u','i',{muted:true,note:undefined})).toMatchObject({muted:true});
  expect(p.queries[0].ops).toEqual([['update',{muted:true}],['eq','user_id','u'],['eq','issuer_id','i'],['select','*']]);
  await supabaseCompanyDb(p.client).patchWatch('u','i',{});
  expect(p.queries[1].ops).toEqual([['select','*'],['eq','user_id','u'],['eq','issuer_id','i'],['limit',1]]);
  const d=stub({from:()=>({data:[{issuer_id:'i'}],error:null})});
  expect(await supabaseCompanyDb(d.client).deleteWatch('u','i')).toBe(true);
  expect(d.queries[0].ops).toEqual([['delete'],['eq','user_id','u'],['eq','issuer_id','i'],['select','issuer_id']]);
  expect(await supabaseCompanyDb(stub().client).deleteWatch('u','i')).toBe(false);
 });
 it('inboxPage refuses an unparsable timestamp instead of crashing on a null key',()=>{
  const row=(seen:string)=>({row:{event_id:hex('a')} as never,seen});
  expect(()=>inboxPage([row('2026-11-06T10:00:00Z'),row('yesterday')],5)).toThrow(CompanyDbError);
 });
});

describe('cursors and timestamps',()=>{
 it('tsKey orders PostgREST, node-postgres and ISO forms of the same instant identically, to the microsecond',()=>{
  const k=tsKey('2026-11-06T10:00:00.123456+00:00');
  expect(tsKey('2026-11-06 10:00:00.123456+00')).toBe(k);
  expect(tsKey('2026-11-06T10:00:00.123456Z')).toBe(k);
  expect(tsKey('2026-11-06 18:00:00.123456+08')).toBe(k);
  expect(tsKey('2026-11-06T10:00:00.123Z')! < k!).toBe(true);
  expect(tsKey('2026-11-06T10:00:00Z')).toBe(tsKey('2026-11-06 10:00:00+00'));
  for(const bad of ['yesterday','2026-11-06','2026-11-06T10:00:00.1234567Z','2026-11-06T10:00:00+00:00),x'])expect(tsKey(bad)).toBeNull();
 });
 it('decodes only well-formed cursors',()=>{
  const id='d'.repeat(64);
  expect(decodeInboxCursor(encodeCursor(['2026-11-06 10:00:00.5+00',id]))).toEqual(['2026-11-06 10:00:00.5+00',id]);
  for(const bad of ['', 'x', encodeCursor(['nope',id]), encodeCursor(['2026-11-06T10:00:00Z','x'])])expect(()=>decodeInboxCursor(bad)).toThrow(CompanyDbError);
 });
});

describe('snapshot readers',()=>{
 it('memorySnapshotReader: a publish queued right before the read yields one consistent state (retry), never a mix',async()=>{
  const {facts,iss,x}=await memoryStream();
  const fb=randomUUID();await facts.claimLease(iss,'US',fb,600).catch(()=>false);
  const lease=(await facts.scopeRows('US',[iss]))[0].lease_batch_id;
  const h=filingInsert(iss,{availableDate:'2024-06-01',formType:'10-Q',fiscalPeriod:'Q2',periodEnd:'2024-06-30'});
  const run=await facts.beginRun(iss,'US',lease??fb,1);
  await facts.stageFilings(run,[h]);
  const z=factInsert(iss,h,{concept:'net_income_parent',value:'9',period_start:'2024-04-01',period_end:'2024-06-30'});
  await facts.stageFacts(run,[z]);
  const queued=facts.publishRun(run,[h.filing_id]);   // not awaited: runs first on the facts chain
  const out=await memorySnapshotReader(facts)(iss,'US',{concepts:null,asOf:'2030-01-01',history:true});
  await queued;
  expect(out.stateRev).toBe(2);
  expect(out.rows.map(r=>r.fact_id)).toContain(z.fact_id);
  expect(out.rows.map(r=>r.fact_id)).toContain(x.fact_id);
  expect(out.filings.find(r=>r.filingId===h.filing_id)!.factCount).toBe(1);
 });
 it('memorySnapshotReader gives up with snapshot_unstable when the stream keeps moving',async()=>{
  const {facts,iss}=await memoryStream();
  let n=0;   // every scope() read reports a newer state_rev: the start and end revisions never agree
  const moving={...facts,scope:()=>facts.scope().map(q=>({...q,state_rev:q.state_rev+(++n)})),facts:()=>facts.facts(),filings:()=>facts.filings(),readFacts:facts.readFacts} as typeof facts;
  await expect(memorySnapshotReader(moving)(iss,'US',{concepts:null,asOf:'2030-01-01',history:true})).rejects.toMatchObject({code:'internal',message:'snapshot_unstable'});
 });
 it('requests labelled filing details separately from the standard facts envelope',async()=>{
  const nonstandard=[{concept:'revenue',duration:'NONSTANDARD',start:'2025-09-01',end:'2025-12-21',value:'71',unit:'USD'}];
  const s=stub({rpc:()=>({data:{facts:{state_rev:3,rows:[],truncated:false},filings:[{filingId:'stub',nonstandard}]},error:null})});
  const out=await readSnapshot(s.client,'i','US',{concepts:null,asOf:'2026-03-01',history:true,includeNonstandard:true});
  expect(s.calls[0].fn).toBe('company_filing_snapshot');
  expect(out).toMatchObject({rows:[],filings:[{filingId:'stub',nonstandard}]});
 });
 it('readSnapshot calls company_read_snapshot and converts the envelope with resultFromEnvelope',async()=>{
  const fact={fact_id:'f1',issuer_id:'i',market:'US',filing_id:'g1',run_id:'r',concept:'revenue',source_concept:'Revenues',statement:'IS',period_start:'2023-01-01',period_end:'2023-12-31',duration:'12M',value:'100.50',value_text:'100.50',unit:'USD',consolidation:'consolidated',available_date:'2024-02-01',mapping_gen:1,mapping_version:'facts-map/1',status:'ok',raw_hash:'h',created_at:'2024-02-01T00:00:00+00:00',disclosure_seq:1,is_current:true,is_revision:false};
  const filing={filingId:'g1',formType:'10-K',fiscalYear:2023,fiscalPeriod:'FY',periodEnd:'2023-12-31',availableDate:'2024-02-01',sourceRef:'0000320193-24-000001',source:'edgar',url:'https://www.sec.gov/x',documentUrl:null,citation:'edgar',linkAttempts:0,factCount:1,mappingGen:1};
  const s=stub({rpc:()=>({data:{facts:{state_rev:3,rows:[fact],truncated:false,row_count:1},filings:[filing]},error:null})});
  const out=await readSnapshot(s.client,'i','US',{concepts:['revenue'],asOf:'2030-01-01',history:true});
  expect(s.calls).toEqual([{fn:'company_read_snapshot',args:{p_issuer:'i',p_market:'US',p_concepts:['revenue'],p_as_of:'2030-01-01',p_from:null,p_to:null,p_history:true,p_limit:null}}]);
  expect(out).toEqual({stateRev:3,truncated:false,rows:[{...fact,value:'100.50'}],filings:[filing]});
  const e=stub({rpc:()=>({data:null,error:{message:'permission denied for function company_read_snapshot',code:'42501'}})});
  await expect(readSnapshot(e.client,'i','US',{concepts:null,asOf:'2030-01-01',history:false})).rejects.toMatchObject({code:'internal'});
 });
 it('memorySnapshotReader: ok facts of the active generation, filings with mapping_gen > 0 and available by asOf, factCount and citation in-snapshot',async()=>{
  const {facts,iss,f,g,x,y}=await memoryStream();
  const read=memorySnapshotReader(facts);
  const all=await read(iss,'US',{concepts:null,asOf:'2030-01-01',history:true});
  expect({rev:all.stateRev,trunc:all.truncated,facts:all.rows.map(r=>r.fact_id).sort()}).toEqual({rev:1,trunc:false,facts:[x.fact_id,y.fact_id].sort()});
  expect(all.filings.map(r=>[r.filingId,r.factCount,r.citation,r.mappingGen])).toEqual([[g.filing_id,0,'edgar',1],[f.filing_id,2,'edgar',1]]);
  const early=await read(iss,'US',{concepts:['revenue'],asOf:'2024-03-01',history:false});
  expect({facts:early.rows.map(r=>r.fact_id),filings:early.filings.map(r=>r.filingId)}).toEqual({facts:[x.fact_id],filings:[f.filing_id]});
 });
});

it('applies filing sources before event pagination',async()=>{
 const s=stub({from:()=>({data:[],error:null})});
 const db=supabaseCompanyDb(s.client,async()=>['edgar']);
 await db.eventsOfIssuer('i','US',{limit:1});
 await db.eventsOfIssuers(['i'],{limit:1});
 for(const q of s.queries){
  expect(q.ops).toContainEqual(['select','*,filings!inner(source)']);
  expect(q.ops).toContainEqual(['in','filings.source',['edgar']]);
 }
});
