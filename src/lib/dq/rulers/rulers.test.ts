import {describe,expect,it} from 'vitest';
import {memoryTableClient} from '../../db/memory-table-client';
import {evaluateAll,type FreshStatus} from '../freshness';
import {freshnessRuler,dualSourceRuler,goldRuler,quarantineRuler,placeholderRuler,readRulers} from './index';
import {writeSnapshots,readTrend} from './snapshot';

const now=new Date('2026-12-13T00:00:00Z'),stamp=now.toISOString();
const base=evaluateAll([],now,{})[0];
const fresh=(...states:FreshStatus[])=>freshnessRuler(states.map((status,i)=>({...base,dataset:String(i),status,staleDays:status==='stale'?4:null})),now);
describe('freshness',()=>{
 it('excludes disabled and one-off rows',()=>{
  expect(fresh('fresh','fresh','fresh','fresh','fresh','fresh','fresh','stale','disabled','one_off')).toMatchObject({
   numerator:7,denominator:8,status:'fail',detail:{counts:{fresh:7,stale:1},by_dataset:{7:'stale'},unresolved_over_3d:1}});
 });
 it('lists not-started reasons outside the denominator',()=>{
  const pending=evaluateAll([],now,{}).find(r=>r.dataset==='industry.marks')!;
  expect(freshnessRuler([pending,{...base,status:'fresh'}],now)).toMatchObject({
   status:'pass',numerator:1,denominator:1,detail:{not_started:1,not_started_datasets:[{dataset:pending.dataset,reason:pending.policy.notStarted}]}});
 });
 it('passes when fresh',()=>expect(fresh('fresh').status).toBe('pass'));
 it('has no rate without enabled rows',()=>expect(fresh('disabled')).toMatchObject({status:'unmeasured',value:null}));
 it.each(['error','never_ok'] as const)('fails on %s',status=>expect(fresh(status).status).toBe('fail'));
});

const pair={pair:'us.fixture',market:'US',matched:4381,mismatched:0,unlinked:0,notCompared:0,measuredAt:stamp} as const;
describe('dual source',()=>{
 it('fails even at 100% with unlinked rows',()=>expect(dualSourceRuler([{...pair,unlinked:67}])).toMatchObject({value:1,status:'fail',detail:{unlinked:67}}));
 it('excludes CN',()=>expect(dualSourceRuler([pair,{...pair,market:'CN',mismatched:1}])).toMatchObject({status:'pass',denominator:4381,detail:{cn:'no_second_source'}}));
 it('does not divide by zero',()=>expect(dualSourceRuler([{...pair,matched:0}])).toMatchObject({status:'unmeasured',value:null}));
 it('reports the actual measurement date even for an old mismatch',()=>{
  const measuredAt='2025-01-01';
  expect(dualSourceRuler([{...pair,measuredAt,mismatched:1}])).toMatchObject({status:'fail',measuredAt,value:4381/4382});
 });
});
const gold=(pass:number,evaluated=144,finished_at=stamp,population=144)=>goldRuler({finished_at,summary:{population,correctness:{pass},coverage:{evaluated}}},now);
describe('gold',()=>{
 it('has no reading before a run',()=>expect(goldRuler(null,now).status).toBe('unmeasured'));
 it('requires a nonempty set',()=>expect(gold(0,0,stamp,0).status).toBe('unmeasured'));
 it('passes at 144',()=>expect(gold(144).status).toBe('pass'));
 it('fails at 143',()=>expect(gold(143).status).toBe('fail'));
 it('keeps missing entries in the denominator',()=>expect(gold(140,140)).toMatchObject({status:'fail',value:140/144,detail:{not_compared:4}}));
 it('expires only after nine days',()=>{
  expect(gold(144,144,'2026-12-04').status).toBe('pass');
  expect(gold(143,144,'2026-12-03').status).toBe('stale');
 });
});
const reason={dataset:'fixture',reason:'gap',open:2,oldestAt:stamp,over14d:0,approved:true};
describe('quarantine',()=>{
 it('passes with coverage',()=>expect(quarantineRuler([reason],now).status).toBe('pass'));
 it('passes with no open items',()=>expect(quarantineRuler([],now)).toMatchObject({status:'pass',value:0}));
 it('requires a rule',()=>expect(quarantineRuler([{...reason,approved:false}],now)).toMatchObject({status:'fail',detail:{reasons_without_rule:1}}));
 it('counts only old items within a reason',()=>expect(quarantineRuler([{...reason,oldestAt:'2026-11-01',over14d:1}],now)).toMatchObject({status:'fail',value:1,detail:{open:2,over_14d:1}}));
});
it.each(['provenance','calibration'] as const)('leaves %s unmeasured',id=>expect(placeholderRuler(id)).toMatchObject({ruler:id,status:'unmeasured',value:null,measuredAt:null,detail:{reason:'phase_2'}}));

it('overwrites daily and returns the last measurement per UTC week in order',async()=>{
 const client=memoryTableClient({dq_ruler_snapshots:['snapshot_date','ruler']});
 for(const date of ['2026-11-29','2026-11-30','2026-12-06','2026-12-07'])await writeSnapshots([gold(143)],date,'a',client);
 await writeSnapshots([gold(144)],'2026-12-07','b',client);
 expect(client.rows('dq_ruler_snapshots')).toHaveLength(4);
 expect(await readTrend('gold',2,client,now)).toEqual([{date:'2026-12-06',value:143/144,status:'fail'},{date:'2026-12-07',value:1,status:'pass'}]);
});

it('reads the latest completed report and US cycle, and counts individual overdue items',async()=>{
 const c=memoryTableClient(),pair='us.companyfacts_vs_ixbrl';
 for(const [run_id,mode,finished_at] of [['a','report','2026-12-12'],['b','gate',stamp],['c','report',null]]){
  await c.insert('dq_eval_runs',{run_id,mode,finished_at,kind:'official_reconciliation',summary:{population:3,correctness:{pass:2},coverage:{evaluated:2}}});
 }
 await c.insert('dq_reconcile_cycles',{pair,cycle_id:'recent',finished_at:stamp});
 for(const issuer_id of ['a','b','c'])await c.insert('fact_sync_scope',{issuer_id,market:'US'});
 await c.insert('fact_sync_scope',{issuer_id:'d',market:'CN'});
 await c.insert('dq_reconciliations',{id:'0',pair,cycle_id:'recent',issuer_id:'superseded',natural_key:'2',passed:false});
 for(const [id,cycle_id,outcome,passed] of [['1','old','compared',false],['2','recent','compared',true],['3','recent','left_unlinked',false],['4','recent','compared',false]]){
  await c.insert('dq_reconciliations',{id,natural_key:id,pair,cycle_id,outcome,passed,issuer_id:id==='1'?'old':id==='3'?'b':'a'});
 }
 for(const created_at of ['2026-11-28','2026-11-29'])await c.insert('dq_quarantine',{id:created_at,dataset:'fixture',reason_code:'gap',status:'open',created_at});
 const readings=await readRulers(c,now);
 expect(readings.find(r=>r.ruler==='gold')).toMatchObject({value:2/3,measuredAt:'2026-12-12'});
 expect(readings.find(r=>r.ruler==='dual_source')).toMatchObject({value:0.5,detail:{unlinked:1,covered_issuers:2,us_universe:3}});
 expect(readings.find(r=>r.ruler==='quarantine')).toMatchObject({detail:{over_14d:1,reasons_without_rule:1}});
});

it('keeps issuer coverage when the US universe cannot be read',async()=>{
 const client=memoryTableClient(),pair='us.companyfacts_vs_ixbrl';
 await client.insert('dq_reconcile_cycles',{pair,cycle_id:'only',finished_at:stamp});
 await client.insert('dq_reconciliations',{id:'1',pair,cycle_id:'only',issuer_id:'a',natural_key:'k',passed:true});
 const readings=await readRulers({...client,count:async()=>{throw new Error('count_unavailable');}},now);
 expect(readings.find(r=>r.ruler==='dual_source')).toMatchObject({value:1,detail:{covered_issuers:1,us_universe:null}});
});

it('counts continuous never-ok observations beyond three days but resets after a recovery',async()=>{
 const c=memoryTableClient();
 const [a,b]=evaluateAll([],now,process.env).filter(r=>r.status==='never_ok');
 for(const day of [9,10,11,12]){
  const date='2026-12-'+String(day).padStart(2,'0');
  await c.insert('dq_ruler_snapshots',{ruler:'freshness',snapshot_date:date,computed_at:date+'T00:00:00Z',
   detail:{by_dataset:{[a.dataset]:'never_ok',[b.dataset]:day===10?'fresh':'error'}}});
 }
 expect((await readRulers(c,now)).find(r=>r.ruler==='freshness')?.detail.unresolved_over_3d).toBe(1);
});

it('covers only approved dataset/reason combinations across quarantine pages',async()=>{
 const c=memoryTableClient();
 for(let i=0;i<=1000;i++)await c.insert('dq_quarantine',{id:i,dataset:i===1000?'second':'first',reason_code:'gap',status:'open',created_at:stamp});
 await c.insert('dq_disposition_rules',{rule_id:'1',dataset:'first',reason_code:'gap',status:'approved'});
 await c.insert('dq_disposition_rules',{rule_id:'2',dataset:'second',reason_code:'gap',status:'draft'});
 const q=(await readRulers(c,now)).find(r=>r.ruler==='quarantine');
 expect(q).toMatchObject({status:'fail',detail:{open:1001,reasons_without_rule:1}});
});
