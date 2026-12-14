import {memoryTableClient} from '../db/memory-table-client';
import {describe,it,expect} from 'vitest';
import {RESTORABLE_CHECK_MAX,RESTORABLE_CONCURRENCY,dashboardDatasets,loadDqDashboard,parseDqQuery,summarizeDq,restorableOf,withRestorable,within} from './dashboard';
import {DQ_DATASET_NAMES} from './datasets';
import type {Row,SelectOptions,TableClient} from '../db/table-client';

describe('summarizeDq',()=>{
 it('counts batches by status, non-fresh datasets by status, and keeps real totals',()=>{
  const out=summarizeDq({
   batches:[{dataset:'facts',status:'success'},{dataset:'facts',status:'partial'},{dataset:'macro',status:'failed'}],
   freshness:[{dataset:'facts.us',status:'fresh',stored_status:'fresh'},{dataset:'macro',status:'stale',stored_status:'fresh'},{dataset:'facts.cn',status:'missing',stored_status:'missing'}],
   openQuarantineTotal:14,
   failedReconciliationsTotal:3,
  });
  expect(out).toEqual({
   batchesByStatus:{success:1,partial:1,failed:1},
   freshnessTotal:3,
   notFresh:[{dataset:'macro',status:'stale',stored_status:'fresh',drifted:true},{dataset:'facts.cn',status:'missing',stored_status:'missing',drifted:false}],
   notFreshByStatus:{stale:1,missing:1,error:0},
   openQuarantineTotal:14,
   failedReconciliationsTotal:3,
  });
 });
});

describe('dashboardDatasets',()=>{
 it('is the registry plus every loaded dataset and the selection, unique and sorted',()=>{
  expect(dashboardDatasets(['macro.cpi','facts.us',null,'',42],'zz.selected')).toEqual([...new Set([...DQ_DATASET_NAMES,'macro.cpi','zz.selected'])].sort());
  expect(dashboardDatasets([])).toEqual([...DQ_DATASET_NAMES].sort());
 });
});

describe('within',()=>{
 it('keeps rows inside the window and drops unparseable timestamps',()=>{
  const now=new Date('2026-11-04T12:00:00Z');
  const rows=[{started_at:'2026-11-04T01:00:00Z'},{started_at:'2026-11-03T11:00:00Z'},{started_at:'garbage'},{started_at:null}];
  expect(within(rows,'started_at',now,86_400_000)).toEqual([{started_at:'2026-11-04T01:00:00Z'}]);
 });
 it('tolerates up to 60s of clock skew into the future, but not more',()=>{
  const now=new Date('2026-11-04T12:00:00Z');
  const rows=[{at:'2026-11-04T12:00:59Z'},{at:'2026-11-04T12:01:00Z'},{at:'2026-11-04T12:01:01Z'}];
  expect(within(rows,'at',now,86_400_000)).toEqual([{at:'2026-11-04T12:00:59Z'},{at:'2026-11-04T12:01:00Z'}]);
 });
});

describe('parseDqQuery',()=>{
 const q=(s:string)=>parseDqQuery(new URLSearchParams(s));
 it('defaults page 1 and pageSize 50 with no dataset',()=>{
  expect(q('')).toEqual({ok:true,query:{dataset:undefined,page:1,pageSize:50}});
 });
 it('accepts a valid dataset and paging',()=>{
  expect(q('dataset=facts.us&page=3&pageSize=200')).toEqual({ok:true,query:{dataset:'facts.us',page:3,pageSize:200}});
 });
 it('rejects non-integer, zero, and oversized paging',()=>{
  expect(q('page=0')).toEqual({ok:false,error:'invalid_page'});
  expect(q('page=1.5')).toEqual({ok:false,error:'invalid_page'});
  expect(q('pageSize=201')).toEqual({ok:false,error:'invalid_page_size'});
  expect(q('pageSize=abc')).toEqual({ok:false,error:'invalid_page_size'});
 });
 it('accepts any printable dataset up to 64 chars (equality filter only)',()=>{
  expect(q('dataset=Facts')).toEqual({ok:true,query:{dataset:'Facts',page:1,pageSize:50}});
  expect(q('dataset=a%20b')).toEqual({ok:true,query:{dataset:'a b',page:1,pageSize:50}});
  expect(q('dataset=%E8%A1%8C%E6%83%85')).toEqual({ok:true,query:{dataset:'行情',page:1,pageSize:50}});
  expect(q(`dataset=${'x'.repeat(64)}`).ok).toBe(true);
 });
 it('rejects control characters and datasets longer than 64 chars',()=>{
  expect(q('dataset=a%00b')).toEqual({ok:false,error:'invalid_dataset'});
  expect(q('dataset=a%0Ab')).toEqual({ok:false,error:'invalid_dataset'});
  expect(q('dataset=a%7Fb')).toEqual({ok:false,error:'invalid_dataset'});
  expect(q(`dataset=${'x'.repeat(65)}`)).toEqual({ok:false,error:'invalid_dataset'});
 });
});

describe('parseDqQuery market',()=>{
 const q=(s:string)=>parseDqQuery(new URLSearchParams(s));
 it('accepts market US|CN once and rejects anything else',()=>{
  expect(q('market=US')).toEqual({ok:true,query:{dataset:undefined,page:1,pageSize:50,market:'US'}});
  expect(q('market=CN&dataset=facts.cn')).toEqual({ok:true,query:{dataset:'facts.cn',page:1,pageSize:50,market:'CN'}});
  expect(q('market=')).toEqual({ok:true,query:{dataset:undefined,page:1,pageSize:50}});
  for(const s of ['market=HK','market=us','market=US&market=CN'])expect(q(s)).toEqual({ok:false,error:'invalid_market'});
 });
});

describe('loadDqDashboard',()=>{
 const stub=(counts:(table:string,match:Row)=>number)=>{
  const calls:{op:string;table:string;match:Row;opts?:SelectOptions}[]=[];
  const client:TableClient={
   insert:async()=>{throw new Error('read only');},
   update:async()=>{throw new Error('read only');},
   upsert:async()=>{throw new Error('read only');},
   rpc:async(fn)=>{if(fn!=='dq_reconcile_failed_counts')throw new Error('read only');return [];},
   count:async(table,match)=>{calls.push({op:'count',table,match});return counts(table,match);},
   select:async(table,match,opts)=>{
    calls.push({op:'select',table,match,opts});
    if(table==='dq_quarantine')return [{id:'q1',dataset:'facts.us',status:'open'}];
    return [];
   },
  };
  return {client,calls};
 };

 it('keeps the open-quarantine KPI global while the pager total follows the dataset filter',async()=>{
  const {client,calls}=stub((table,match)=>{
   if(table==='dq_quarantine')return 'dataset' in match?4:17;
   if(table==='dq_reconciliations')return 2;
   return 0;
  });
  const out=await loadDqDashboard(client,{dataset:'facts.us',page:2,pageSize:50},new Date('2026-11-04T12:00:00Z'));
  expect(out.summary.openQuarantineTotal).toBe(17);
  expect(out.quarantine).toEqual({rows:[{id:'q1',dataset:'facts.us',status:'open'}],page:2,pageSize:50,total:4});
  expect(out.summary.failedReconciliationsTotal).toBe(2);
  expect(calls.filter(c=>c.table==='dq_reconciliations').map(c=>c.match)).toEqual([{passed:false,outcome:'compared'},{passed:false,outcome:'compared'}]);
  const qCounts=calls.filter(c=>c.op==='count'&&c.table==='dq_quarantine').map(c=>c.match);
  expect(qCounts).toEqual(expect.arrayContaining([{status:'open'},{status:'open',dataset:'facts.us'}]));
  const page=calls.find(c=>c.op==='select'&&c.table==='dq_quarantine');
  expect(page?.match).toEqual({status:'open',dataset:'facts.us'});
  expect(page?.opts).toMatchObject({limit:50,offset:50,orderBy:'created_at',desc:true});
  expect(out.datasets).toEqual(expect.arrayContaining(['entities.sec','dq.calendar.cn','reconcile.facts.lineage_same_day','facts.us']));
  expect(out.datasets).toEqual([...out.datasets].sort());
 });

 it('without a dataset filter both totals come from the same global count',async()=>{
  const {client}=stub((table)=>table==='dq_quarantine'?9:0);
  const out=await loadDqDashboard(client,{page:1,pageSize:50},new Date('2026-11-04T12:00:00Z'));
  expect(out.summary.openQuarantineTotal).toBe(9);
  expect(out.quarantine.total).toBe(9);
 });
 it('adds the calendar, claims and per-pair blocks; the calendar rows follow the market filter',async()=>{
  const {client,calls}=stub(()=>0);
  const out=await loadDqDashboard(client,{page:1,pageSize:50,market:'CN'},new Date('2026-11-04T12:00:00Z'));
  expect(out.calendar).toMatchObject({overdueByMarket:{US:0,CN:0},rows:[],noRuleRows:[]});
  expect(out.claims).toEqual({rows:[],total:0,securitiesByIssuer:{}});
  expect(Object.keys(out.reconciliationsByPair)).toHaveLength(7);
  const calSelects=calls.filter(c=>c.op==='select'&&c.table==='dq_filing_expectations');
  expect(calSelects.length).toBeGreaterThan(0);
  expect(calSelects.every(c=>c.match.market==='CN')).toBe(true);
  const calCounts=calls.filter(c=>c.op==='count'&&c.table==='dq_filing_expectations').map(c=>c.match.market);
  expect(new Set(calCounts)).toEqual(new Set(['US','CN']));
 });

 it('computes restorable on the server for reconcile_mismatch rows only',async()=>{
  const mk=(id:string,reason:string):Row=>({id,dataset:'reconcile.x',status:'open',reason_code:reason,detail:{latest_result:{passed:true,inputs_hash:'h'}}});
  const rows=[mk('q1','reconcile_mismatch'),mk('q2','reconcile_mismatch'),mk('q3','same_day_conflict')];
  const {client}=stub(()=>0);
  const c2:TableClient={...client,select:async(table)=>table==='dq_quarantine'?rows:[]};
  const now=new Date('2026-11-04T12:00:00Z');
  const withHash=await loadDqDashboard(c2,{page:1,pageSize:50},now,{inputsHashNow:async item=>item.id==='q1'?'h':'x'});
  expect(withHash.quarantine.rows.map(r=>r.restorable)).toEqual([true,false,undefined]);
  expect(withHash.quarantine.rows.map(r=>r.restorable_checked)).toEqual([true,true,undefined]);
  expect('restorable' in withHash.quarantine.rows[2]).toBe(false);
  const without=await loadDqDashboard(c2,{page:1,pageSize:50},now);
  expect(without.quarantine.rows.map(r=>r.restorable)).toEqual([false,false,undefined]);
  expect(without.quarantine.rows.map(r=>r.restorable_checked)).toEqual([false,false,undefined]);
  const unavailable=await loadDqDashboard(c2,{page:1,pageSize:50},now,{inputsHashNow:async()=>({unavailable:'inputs_unavailable'})});
  expect(unavailable.quarantine.rows[0].restorable).toBe(false);
 });
});

describe('withRestorable (bounded restore checks)',()=>{
 const mk=(i:number,over:Row={}):Row=>({id:`q${i}`,dataset:'reconcile.x',natural_key:`k${i}`,reason_code:'reconcile_mismatch',detail:{latest_result:{passed:true,inputs_hash:'h'}},...over});
 it('checks at most RESTORABLE_CHECK_MAX rows, the rest are unchecked and not restorable',async()=>{
  const rows=Array.from({length:RESTORABLE_CHECK_MAX+5},(_,i)=>mk(i));
  let calls=0;
  const out=await withRestorable(rows,async()=>{calls++;return 'h';});
  expect(calls).toBe(RESTORABLE_CHECK_MAX);
  expect(out.slice(0,RESTORABLE_CHECK_MAX).every(r=>r.restorable===true&&r.restorable_checked===true)).toBe(true);
  expect(out.slice(RESTORABLE_CHECK_MAX).every(r=>r.restorable===false&&r.restorable_checked===false)).toBe(true);
 });
 it('rows that cannot be restorable from the stored result do not use the check budget',async()=>{
  const dead=Array.from({length:30},(_,i)=>mk(100+i,{detail:{latest_result:{passed:false,inputs_hash:'h'}}}));
  let calls=0;
  const out=await withRestorable([...dead,mk(1)],async()=>{calls++;return 'h';});
  expect(calls).toBe(1);
  expect(out[30]).toMatchObject({restorable:true,restorable_checked:true});
  expect(out[0]).toMatchObject({restorable:false,restorable_checked:true});
 });
 it('memoises per (dataset, natural_key) and runs at most RESTORABLE_CONCURRENCY at once',async()=>{
  const rows=[mk(1),mk(1,{id:'dupe'}),mk(2),mk(3),mk(4),mk(5),mk(6),mk(7)];
  const seen:string[]=[];let active=0,peak=0;
  const out=await withRestorable(rows,async item=>{seen.push(String(item.natural_key));active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,5));active--;return 'h';});
  expect(seen.filter(k=>k==='k1')).toHaveLength(1);
  expect(out.every(r=>r.restorable===true)).toBe(true);
  expect(peak).toBeGreaterThan(1);expect(peak).toBeLessThanOrEqual(RESTORABLE_CONCURRENCY);
 });
 it('a throwing hash function, and a failed latest_result whose hash matches, are not restorable',async()=>{
  expect(await restorableOf(mk(1),async()=>{throw new Error('boom');})).toBe(false);
  expect((await withRestorable([mk(1)],async()=>{throw new Error('boom');}))[0]).toMatchObject({restorable:false,restorable_checked:true});
  const failed=mk(2,{detail:{latest_result:{passed:false,inputs_hash:'h'}}});
  expect(await restorableOf(failed,async()=>'h')).toBe(false);
  expect((await withRestorable([failed],async()=>'h'))[0].restorable).toBe(false);
 });
});

it('includes missing registry entries and excludes disabled and one-off entries from problems',async()=>{
 const client=memoryTableClient();
 await client.insert('broker_research_settings',{id:1,public_enabled:true});
 const {summary,freshness}=await loadDqDashboard(client,{page:1,pageSize:50},new Date('2026-12-09'));
 expect(freshness).toHaveLength(DQ_DATASET_NAMES.length);
 expect(summary.notFresh).toContainEqual(expect.objectContaining({dataset:'broker_research',status:'never_ok'}));
 expect(summary.notFresh.some(r=>r.status==='disabled'||r.status==='one_off'||r.status==='not_started')).toBe(false);
 expect(summary.notFreshByStatus.missing).toBe(summary.notFresh.length);
});

it('loads latest unlinked reasons and strips payloads from the global individual decision log',async()=>{
 const client=memoryTableClient();
 const pair='us.companyfacts_vs_ixbrl';
 await client.insert('dq_quarantine',{dataset:'fixture',resolution_kind:'manual',status:'resolved_reject',payload:{private:true}});
 await client.insert('dq_ruler_snapshots',{ruler:'freshness',snapshot_date:'2026-12-10',detail:{unresolved_since:{fixture:'2026-12-03'}}});
 client.rpc=async fn=>fn==='dq_unlinked_reasons'?[{pair,reason:'filing_absent',n:'2',oldest_at:'2026-12-01'}]
  :[{pair,matched:1,failed:0,unlinked:2,not_compared:0}];
 const data=await loadDqDashboard(client,{page:1,pageSize:50},new Date('2026-12-11'));
 expect(data.unlinkedGroups).toEqual([{pair,reason:'filing_absent',n:2,oldestAt:'2026-12-01'}]);
 expect(data.unresolvedSince).toEqual({fixture:'2026-12-03'});
 expect(data.manual[0]).toMatchObject({dataset:'fixture',status:'resolved_reject'});
 expect(data.manual[0]).not.toHaveProperty('payload');
});
