import {describe,expect,it} from 'vitest';
import {buildPayload} from './payload';
import {summarize} from './summary';
import {buildUnits} from './units';
import type {TrJudgment,TrSettlement} from './types';

const now='2026-12-01T00:00:00.000Z';
const judgment=(judgment_id:string,subject_key:string,reference_period:string):TrJudgment=>({
 judgment_id,subject_key,reference_period,subject_type:'macro_region',methodology_id:'macro_regime',methodology_version:'v2',
 as_of:reference_period+'-01',registered_at:now,retrospective:false,abstained:false,abstain_reason:null,
 selected:'recovery',condition_text:{zh:'复苏',en:'Recovery'},settle_after:now,settle_by:now,
});
const event=(judgment_id:string,kind:TrSettlement['kind']):TrSettlement=>({
 judgment_id,kind,settlement_id:judgment_id,seq:1,outcome:kind==='settled'?'miss':null,
 realized_class:null,reason:null,actor:null,settled_at:now,
});
const units=buildUnits([judgment('a','US','2025-11'),judgment('b','US','2026-10'),judgment('c','CN','2026-10')],
 [event('a','settled'),event('b','void'),event('c','withdrawn')],now);
const input={now,units:{...units,units:[...units.units].reverse()},groups:summarize(units.units),hidden:[],calibration:null,
 ledger:{first_day:null,latest:null}};

describe('track record payload',()=>{
 it('retains adverse results in descending period and ascending region order',()=>{
  const p=buildPayload({...input,filter:{subject:null,year:null}});
  expect(p.units.map(u=>u.status)).toEqual(['withdrawn','void','not_held']);
  expect(p.units[0].detail_href).toBe('/api/judgments/c');
  expect(p.summary[0]).toMatchObject({ratio:null,counts:{total:3,n_decided:1,not_held:1}});
  expect(p.threshold_n_decided).toBe(20);
  expect(p.scope_note).toBe('macro_regime_revision_stability');
 });
 it.each([['US',null,2],[null,'2026',2],['US','2026',1]] as const)('filters units and groups by %s and %s',(subject,year,n)=>{
  const p=buildPayload({...input,filter:{subject,year}});
  expect(p.units).toHaveLength(n);
  expect(p.summary[0]).toMatchObject({subject_key:subject,year,counts:{total:n}});
  for(const g of p.summary){
   if(subject)expect(g.subject_key).toBe(subject);
   if(year)expect(g.year).toBe(year);
  }
 });
});
