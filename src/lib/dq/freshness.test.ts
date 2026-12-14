import {describe,it,expect} from 'vitest';
import {memoryTableClient} from '../db/memory-table-client';
import {DQ_DATASET_NAMES,inventoryEntry} from './datasets';
import {evaluateFreshness,evaluateAll,CADENCES,computeFreshness,recordAttempt,freshnessOf} from './freshness';

const T=(iso:string)=>new Date(iso);

describe('computeFreshness',()=>{
 it('is missing without a successful run, error after two consecutive failures',()=>{
  expect(computeFreshness({cadence:'daily',lastOkAt:null,consecutiveErrors:0,now:T('2026-11-05T00:00:00Z')})).toBe('missing');
  expect(computeFreshness({cadence:'daily',lastOkAt:T('2026-11-04T00:00:00Z'),consecutiveErrors:2,now:T('2026-11-05T00:00:00Z')})).toBe('error');
  expect(computeFreshness({cadence:'daily',lastOkAt:null,consecutiveErrors:2,now:T('2026-11-05T00:00:00Z')})).toBe('error');
 });
 it('uses cadence windows plus grace: daily 1d+2d, monthly 31d+3d, quarterly 92d+3d, event never stale',()=>{
  const now=T('2026-11-05T00:00:00Z');
  expect(computeFreshness({cadence:'daily',lastOkAt:T('2026-11-02T12:00:00Z'),consecutiveErrors:0,now})).toBe('fresh');
  expect(computeFreshness({cadence:'daily',lastOkAt:T('2026-11-01T12:00:00Z'),consecutiveErrors:0,now})).toBe('stale');
  expect(computeFreshness({cadence:'monthly',lastOkAt:T('2026-10-03T00:00:00Z'),consecutiveErrors:0,now})).toBe('fresh');
  expect(computeFreshness({cadence:'monthly',lastOkAt:T('2026-10-01T00:00:00Z'),consecutiveErrors:0,now})).toBe('stale');
  expect(computeFreshness({cadence:'quarterly',lastOkAt:T('2026-08-10T00:00:00Z'),consecutiveErrors:0,now})).toBe('fresh');
  expect(computeFreshness({cadence:'quarterly',lastOkAt:T('2026-07-25T00:00:00Z'),consecutiveErrors:0,now})).toBe('stale');
  expect(computeFreshness({cadence:'event',lastOkAt:T('2020-01-01T00:00:00Z'),consecutiveErrors:0,now})).toBe('fresh');
 });
 it('lets a weekday-only daily feed survive a weekend (Fri ok -> Mon is fresh)',()=>{
  expect(computeFreshness({cadence:'daily',lastOkAt:T('2026-10-30T22:00:00Z'),consecutiveErrors:0,now:T('2026-11-02T22:00:00Z')})).toBe('fresh');
 });
 it('fails closed: an unparseable lastOkAt is missing, even for event cadence',()=>{
  expect(computeFreshness({cadence:'daily',lastOkAt:new Date('garbage'),consecutiveErrors:0,now:T('2026-11-05T00:00:00Z')})).toBe('missing');
  expect(computeFreshness({cadence:'event',lastOkAt:new Date('garbage'),consecutiveErrors:0,now:T('2026-11-05T00:00:00Z')})).toBe('missing');
  expect(computeFreshness({cadence:'event',lastOkAt:new Date('garbage'),consecutiveErrors:2,now:T('2026-11-05T00:00:00Z')})).toBe('error');
 });
 it('throws invalid_now for an invalid now, before the event shortcut',()=>{
  expect(()=>computeFreshness({cadence:'monthly',lastOkAt:T('2026-11-04T00:00:00Z'),consecutiveErrors:0,now:new Date(NaN)})).toThrow('invalid_now');
  expect(()=>computeFreshness({cadence:'event',lastOkAt:T('2026-11-04T00:00:00Z'),consecutiveErrors:0,now:new Date(NaN)})).toThrow('invalid_now');
  expect(()=>computeFreshness({cadence:'event',lastOkAt:null,consecutiveErrors:5,now:'2026-11-05' as never})).toThrow('invalid_now');
 });
 it('weekly cadence: 7d window plus 2d grace',()=>{
  const now=T('2026-11-10T00:00:00Z');
  expect(computeFreshness({cadence:'weekly',lastOkAt:T('2026-11-01T01:00:00Z'),consecutiveErrors:0,now})).toBe('fresh');   // 8d23h
  expect(computeFreshness({cadence:'weekly',lastOkAt:T('2026-10-31T23:00:00Z'),consecutiveErrors:0,now})).toBe('stale');   // 9d1h
  expect(CADENCES).toEqual(['daily','weekly','monthly','quarterly','event']);
 });
});

describe('recordAttempt',()=>{
 it('checked advances only check and attempt times after a failure',async()=>{
  const c=memoryTableClient(),ok=T('2026-11-01'),now=T('2026-11-03');
  await recordAttempt(c,'facts.us',{kind:'ok',cadence:'daily',now:ok});
  await recordAttempt(c,'facts.us',{kind:'error',note:'offline',cadence:'daily',now:T('2026-11-02')});
  expect(c.rows('dq_freshness')[0].last_checked_at).toBe(ok.toISOString());
  await recordAttempt(c,'facts.us',{kind:'checked',cadence:'daily',now});
  expect(c.rows('dq_freshness')[0]).toMatchObject({last_ok_at:ok.toISOString(),last_checked_at:now.toISOString(),
   last_attempt_at:now.toISOString(),consecutive_errors:1,detail:{last_error:'offline'}});
 });
 it('surfaces the recorded note ahead of legacy error fields',async()=>{
  const c=memoryTableClient(),now=T('2026-11-01');
  await recordAttempt(c,'facts.us',{kind:'error',note:'fetch timed out',detail:{code:'network'},cadence:'daily',now});
  const row=c.rows('dq_freshness')[0];
  expect(row.detail).toEqual({code:'network',last_error:'fetch timed out'});
  expect(evaluateFreshness(inventoryEntry('facts.us').policy,{last_ok_at:null,consecutive_errors:1,detail:row.detail},now,{}).lastErrorNote).toBe('fetch timed out');
 });
 it('upserts the dataset row, resets errors on success and counts consecutive failures',async()=>{
  const c=memoryTableClient();
  await recordAttempt(c,'facts.us',{ok:false,cadence:'daily',now:T('2026-11-05T00:00:00Z'),detail:{code:'network'}});
  expect(c.rows('dq_freshness')[0]).toMatchObject({dataset:'facts.us',status:'missing',consecutive_errors:1,last_ok_at:null,expected_cadence:'daily'});
  await recordAttempt(c,'facts.us',{ok:false,cadence:'daily',now:T('2026-11-05T01:00:00Z')});
  expect(c.rows('dq_freshness')[0]).toMatchObject({status:'error',consecutive_errors:2});
  await recordAttempt(c,'facts.us',{ok:true,cadence:'daily',now:T('2026-11-05T02:00:00Z')});
  expect(c.rows('dq_freshness')[0]).toMatchObject({status:'fresh',consecutive_errors:0,last_ok_at:'2026-11-05T02:00:00.000Z',last_attempt_at:'2026-11-05T02:00:00.000Z'});
 });
 it('rejects an invalid dataset name',async()=>{
  const c=memoryTableClient();
  await expect(recordAttempt(c,'',{ok:true,cadence:'daily'})).rejects.toThrow('invalid_dataset');
 });
 it('rejects an invalid now without writing',async()=>{
  const c=memoryTableClient();
  await expect(recordAttempt(c,'d',{ok:true,cadence:'event',now:new Date('x')})).rejects.toThrow('invalid_now');
  expect(c.rows('dq_freshness')).toEqual([]);
 });
 it('records a weekly attempt',async()=>{
  const c=memoryTableClient();
  expect(await recordAttempt(c,'reconcile.us.companyfacts_vs_ixbrl',{ok:true,cadence:'weekly',now:T('2026-11-05T00:00:00Z')})).toBe('fresh');
  expect(c.rows('dq_freshness')[0]).toMatchObject({expected_cadence:'weekly',status:'fresh'});
 });
});

describe('freshnessOf',()=>{
 it('recomputes status on read so a silent producer becomes stale without a new attempt',async()=>{
  const c=memoryTableClient();
  await recordAttempt(c,'macro',{ok:true,cadence:'daily',now:T('2026-11-01T00:00:00Z')});
  const rows=await freshnessOf(c,T('2026-11-05T00:00:00Z'));
  expect(rows).toEqual([expect.objectContaining({dataset:'macro',stored_status:'fresh',status:'stale'})]);
 });
 it('reports an unknown stored cadence as error instead of throwing',async()=>{
  const c=memoryTableClient();
  await c.insert('dq_freshness',{dataset:'odd',expected_cadence:'hourly',last_ok_at:'2026-11-04T00:00:00Z',consecutive_errors:0,status:'fresh'});
  await recordAttempt(c,'macro',{ok:true,cadence:'daily',now:T('2026-11-04T12:00:00Z')});
  const rows=await freshnessOf(c,T('2026-11-05T00:00:00Z'));
  expect(rows.map(r=>[r.dataset,r.status])).toEqual([['macro','fresh'],['odd','error']]);
 });
 it('reads an unparseable stored last_ok_at as missing',async()=>{
  const c=memoryTableClient();
  await c.insert('dq_freshness',{dataset:'bad',expected_cadence:'event',last_ok_at:'not-a-date',consecutive_errors:0,status:'fresh'});
  const rows=await freshnessOf(c,T('2026-11-05T00:00:00Z'));
  expect(rows.map(r=>[r.dataset,r.status])).toEqual([['bad','missing']]);
 });
 it('reads every row past one page',async()=>{
  const c=memoryTableClient();
  for(let i=0;i<1005;i++)await c.insert('dq_freshness',{dataset:`d${String(i).padStart(4,'0')}`,expected_cadence:'event',last_ok_at:'2026-11-04T00:00:00Z',consecutive_errors:0,status:'fresh'});
  expect(await freshnessOf(c,T('2026-11-05T00:00:00Z'))).toHaveLength(1005);
 });
});

describe('registry freshness',()=>{
 const now=T('2026-12-09T12:00:00Z');
 const sync={DOCUMENTS_SYNC_ENABLED:'1'};
 const row=(last_ok_at:string,consecutive_errors=0)=>({last_ok_at,last_attempt_at:null,consecutive_errors,detail:{}});
 it.each([
  ['entities.sec',row('2026-10-20'),{},{status:'stale',staleDays:15}],
  ['entities.sec',row('2026-11-07'),{},{status:'fresh'}],
  ['documents.edgar',row('2026-11-07'),sync,{status:'stale',staleDays:29}],
  ['documents.edgar',row('2026-11-07'),{},{status:'disabled'}],
  ['reconcile.cn.tushare_vs_cninfo_pdf_gold',null,{FACTS_CN_ENABLED:'1'},{status:'not_started'}],
  ['universe.csi300',row('2026-11-26',1),{},{status:'fresh',lastErrorNote:expect.stringMatching(/\S/)}],
  ['universe.csi300',row('2026-11-26',2),{},{status:'error'}],
  ['dq.calendar.us',row('2026-12-05'),{},{status:'fresh'}],
  ['issuers.a_stock',row('2026-11-26'),{},{status:'stale',unscheduled:true}],
  ['entities.windows',null,{},{status:'one_off'}],
  ['entities.sec',row('2026-10-20',2),{},{status:'stale'}],
 ] as const)('%s %j with %j → %j',(dataset,stored,flags,expected)=>{
  expect(evaluateFreshness(inventoryEntry(dataset).policy,stored,now,flags)).toMatchObject({dataset,...expected});
 });
 it('never hides a stored success behind a not-started marker',()=>{
  const policy=inventoryEntry('industry.marks').policy;
  expect(evaluateFreshness(policy,null,now,{})).toMatchObject({status:'not_started',notStartedReason:policy.notStarted});
  for(const [date,errors,status] of [['2026-12-08',0,'fresh'],['2026-12-08',2,'error'],['2026-11-01',0,'stale'],['invalid',0,'never_ok']] as const){
   expect(evaluateFreshness(policy,row(date,errors),now,{})).toMatchObject({status,notStartedContradicted:true});
  }
 });
 it('requires review only after the review day',()=>{
  const policy=inventoryEntry('entities.windows').policy;
  expect(evaluateFreshness(policy,null,T('2027-03-31T23:59:59Z'),{}).status).toBe('one_off');
  expect(evaluateFreshness(policy,null,T('2027-04-01'),{}).status).toBe('review_due');
 });
 it('includes every registered dataset even without stored rows',()=>{
  expect(evaluateAll([],now,{}).map(r=>r.dataset)).toEqual(DQ_DATASET_NAMES);
 });
 it('ignores stored monthly cadence, frozen status and recent checks for a daily dataset',async()=>{
  const stored={dataset:'facts.us',...row('2026-12-04'),expected_cadence:'monthly',status:'fresh',last_checked_at:now.toISOString()};
  const c=memoryTableClient();
  await c.insert('dq_freshness',stored);
  expect(await freshnessOf(c,now,'facts.us')).toMatchObject([{status:'stale'}]);
  expect(evaluateAll([stored],now,{}).find(r=>r.dataset===stored.dataset)).toMatchObject({status:'stale',lastCheckedAt:stored.last_checked_at});
 });
});

it('uses the broker public switch for persisted reads too',async()=>{
 const client=memoryTableClient();
 const now=T('2026-12-09T12:00:00Z');
 await recordAttempt(client,'broker_research',{ok:true,cadence:'daily',now});
 expect(await freshnessOf(client,now,'broker_research')).toMatchObject([{status:'disabled'}]);
 await client.insert('broker_research_settings',{id:1,public_enabled:true});
 expect(await freshnessOf(client,now)).toMatchObject([{status:'fresh'}]);
});

it('matches the CN sync opt-out and reconciliation opt-in gates',()=>{
 const statuses=(flags:Record<string,string>)=>['facts.cn','reconcile.cn.tushare_vs_cninfo_pdf_gold'].map(dataset=>
  evaluateFreshness(inventoryEntry(dataset).policy,null,new Date(),flags).status);
 expect(statuses({})).toEqual(['never_ok','disabled']);
 expect(statuses({FACTS_CN_ENABLED:'0'})).toEqual(['disabled','disabled']);
 expect(statuses({FACTS_CN_ENABLED:'1'})).toEqual(['never_ok','not_started']);
});
