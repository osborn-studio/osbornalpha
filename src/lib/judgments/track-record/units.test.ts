// src/lib/judgments/track-record/units.test.ts
import {describe,expect,it} from 'vitest';
import {buildUnits,referencePeriodOf,statusOf} from './units';
import type {TrJudgment,TrSettlement} from './types';

const now='2027-03-31T00:00:00.000Z';
const later='2027-03-31T00:00:00.001Z';
const judgment=(judgment_id:string,o:Partial<TrJudgment>={}):TrJudgment=>({
 judgment_id,subject_type:'macro_region',subject_key:'CN',methodology_id:'macro_regime',methodology_version:'v2',
 as_of:'2026-11-01',registered_at:'2026-11-01T00:00:00.000Z',retrospective:false,abstained:false,
 abstain_reason:null,selected:'A',reference_period:'2026-11',condition_text:{zh:'仍为 A',en:'Still A'},
 settle_after:'2027-03-01T00:00:00.000Z',settle_by:now,...o,
});
const abstain=(id:string)=>judgment(id,{abstained:true,selected:null,abstain_reason:'missing_data',
 reference_period:null,condition_text:null,settle_after:null,settle_by:null});
const event=(seq:number,kind:TrSettlement['kind'],outcome:TrSettlement['outcome']=null):TrSettlement=>({
 settlement_id:String(seq),judgment_id:'a',seq,kind,outcome,realized_class:outcome==='hit'?'A':outcome==='miss'?'B':null,
 reason:null,actor:null,settled_at:now,
});
const hit=event(1,'settled','hit'),withdrawn=event(2,'withdrawn'),reopened=event(3,'reopened'),miss=event(4,'settled','miss');
const a=judgment('a'),b=judgment('b');

describe('buildUnits (§5)',()=>{
 it('scores the earliest registration across versions and orders ties by id',()=>{
  const first=judgment('z',{registered_at:'2026-10-31T23:59:59.000Z'});
  const {units}=buildUnits([{...b,methodology_version:'v3'},a,first],[],now);
  expect(units).toHaveLength(1);
  expect(units[0].key).toBe('macro_regime|macro_region|CN|2026-11');
  expect(units[0].scoring?.judgment).toEqual(first);
  expect(units[0].revisions.map(r=>r.judgment.judgment_id)).toEqual(['z','a','b']);
  expect(buildUnits([b,a],[],now).units[0].scoring?.judgment).toEqual(a);
 });
 it('groups abstentions by as_of and skips them for scoring and changes',()=>{
  expect(referencePeriodOf(abstain('a'))).toBe('2026-11');
  expect(buildUnits([abstain('a'),abstain('b')],[],now).units).toMatchObject([{status:'abstained',scoring:null,changes:0}]);
  const rows=[abstain('a'),b,abstain('c'),judgment('d'),judgment('e',{selected:'B'}),judgment('f')];
  expect(buildUnits(rows,[],now).units).toMatchObject([{scoring:{judgment:b},status:'pending',changes:2}]);
 });
 it('excludes retrospective rows before collecting missing periods',()=>{
  const missing=judgment('c',{reference_period:null});
  expect(buildUnits([missing,{...missing,judgment_id:'d',retrospective:true}],[],now))
   .toEqual({units:[],retrospective_excluded:1,ungrouped:[missing]});
 });
 it('keeps revision timelines separate and uses only the scoring result',()=>{
  const events=[miss,withdrawn,hit,reopened,{...hit,judgment_id:'b',settlement_id:'5'}];
  const [unit]=buildUnits([b,a],events,now).units;
  expect(unit).toMatchObject({status:'not_held',realized_class:'B',revisions:[
   {status:'not_held',timeline:[hit,withdrawn,reopened,miss]},{status:'held'},
  ]});
 });
 it('is byte stable across calls and input permutations',()=>{
  const rows=[b,a,judgment('c',{subject_key:'US'}),judgment('e',{reference_period:null}),judgment('d',{reference_period:null})];
  const events=[miss,hit,withdrawn,reopened];
  const run=()=>JSON.stringify(buildUnits(rows,events,now));
  const expected=run();
  expect(run()).toBe(expected);
  expect(JSON.stringify(buildUnits([...rows].reverse(),[...events].reverse(),now))).toBe(expected);
  expect(rows[0]).toBe(b);
  expect(events[0]).toBe(miss);
 });
});

describe('statusOf (§5.3)',()=>{
 it('includes the deadline and respects the latest sequence after reopening',()=>{
  expect(statusOf(a,[],now)).toBe('pending');
  expect(statusOf(a,[],later)).toBe('overdue');
  expect(statusOf(a,[hit],later)).toBe('held');
  expect(statusOf(a,[event(1,'void')],now)).toBe('void');
  expect(statusOf(a,[hit,withdrawn],now)).toBe('withdrawn');
  expect(statusOf(a,[hit,withdrawn,reopened],now)).toBe('pending');
  expect(statusOf(a,[reopened,hit,withdrawn],later)).toBe('overdue');
  expect(statusOf(a,[hit,withdrawn,reopened,miss],now)).toBe('not_held');
  expect(statusOf(abstain('a'),[],later)).toBe('abstained');
 });
});
