// src/lib/judgments/track-record/summary.test.ts
import {describe,expect,it} from 'vitest';
import {summarize,THRESHOLD_N_DECIDED,wilson95} from './summary';
import type {TrUnit,UnitStatus} from './types';

const unit=(status:UnitStatus,subject_key='CN',reference_period='2026-01',realized_class:string|null=null):TrUnit=>({
 key:`macro_regime|macro_region|${subject_key}|${reference_period}`,methodology_id:'macro_regime',subject_type:'macro_region',
 subject_key,reference_period,status,realized_class,changes:0,scoring:null,revisions:[],
});
const decided=Array.from({length:20},(_,i)=>unit(i<15?'held':'not_held',i<10?'CN':'US',
 `2026-${String(i%10+1).padStart(2,'0')}`,i<12?'A':i<17?'B':'C'));

describe('summarize (§6)',()=>{
 it('counts all statuses but only held and not_held contribute to n_decided',()=>{
  const statuses:UnitStatus[]=['held','held','not_held','void','withdrawn','overdue','pending','abstained'];
  expect(summarize(statuses.map(s=>unit(s)))[0].counts).toEqual({
   held:2,not_held:1,void:1,withdrawn:1,overdue:1,pending:1,abstained:1,total:8,n_decided:3,
  });
  expect(summarize([])).toMatchObject([{scope:'all',counts:{total:0},ratio:null}]);
 });
 it('gates each group independently and uses only decided classes for the baseline',()=>{
  expect(THRESHOLD_N_DECIDED).toBe(20);
  const pending=unit('pending','CN','2026-12');
  expect(summarize([...decided.slice(1),pending])[0].ratio).toBeNull();
  const groups=summarize([...decided,pending]);
  expect(groups[0].ratio).toEqual({held_share:0.75,wilson_low:0.531299,wilson_high:0.888138,baseline_share:0.6});
  expect(groups[1].ratio).toBeNull();
 });
 it('omits only the baseline when a decided class is missing',()=>{
  const rows=[{...decided[0],realized_class:null},...decided.slice(1)];
  expect(summarize(rows)[0].ratio).toEqual({held_share:0.75,wilson_low:0.531299,wilson_high:0.888138,baseline_share:null});
 });
 it('orders observed groups by subject ascending and reference year descending',()=>{
  const rows=['US','CN'].flatMap(key=>['2025-12','2026-01'].map(period=>unit('held',key,period)));
  const groups=summarize(rows);
  expect(groups.map(g=>[g.scope,g.subject_key,g.year,g.counts.total])).toEqual([
   ['all',null,null,4],['subject','CN',null,2],['subject','US',null,2],
   ['year',null,'2026',2],['year',null,'2025',2],
   ['subject_year','CN','2026',1],['subject_year','CN','2025',1],
   ['subject_year','US','2026',1],['subject_year','US','2025',1],
  ]);
  expect(JSON.stringify(summarize(rows))).toBe(JSON.stringify(groups));
  expect(JSON.stringify(summarize([...rows].reverse()))).toBe(JSON.stringify(groups));
 });
});

it('rounds Wilson limits to six decimals and includes both endpoints',()=>{
 expect(wilson95(15,20)).toEqual({low:0.531299,high:0.888138});
 expect(wilson95(0,20).low).toBe(0);
 expect(wilson95(20,20).high).toBe(1);
});
