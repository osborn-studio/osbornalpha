import {expect,it} from 'vitest';
import {classifyPeriod} from '../../facts/period-class';
import {sameGrossProfitBasis} from '../../facts/concepts';
import {selectors} from './selectors';

const row={dataset:'facts.us',reason_code:'odd_duration',status:'open',payload:{}};
it('only selects open rows within the rule scope',()=>{
 expect(selectors.all_open_for_reason(row)).toBe(true);
 expect(selectors.all_open_for_reason({...row,status:'resolved_accept'})).toBe(false);
});
it('requires exactly one updated and one original CN candidate, including persisted locators',()=>{
 const match=(...flags:number[])=>selectors.cn_update_flag_pair({...row,dataset:'facts.cn',reason_code:'ambiguous_value',
  payload:{candidates:flags.map(f=>({locator:'invented[ann=,update_flag='+f+',row=1]'}))}});
 expect(match(0,1)).toBe(true);
 expect(match(1,1)).toBe(false);
 expect(match(1,0,0)).toBe(false);
});
it('tracks disclosed US day bounds and rejects invalid dates',()=>{
 const period_start='2024-01-01';
 for(const period_end of ['2024-02-30',...[0,1,90,400,401].map(d=>new Date(Date.UTC(2024,0,d+1)).toISOString().slice(0,10))]){
  expect(selectors.us_nonstandard_period({...row,payload:{key:{period_start,period_end}}})).toBe(classifyPeriod(period_start,period_end)!=='odd');
 }
});
it('exempts US comparatives and mixed pairs only',()=>{
 const gp={...row,reason_code:'identity_gp',payload:{key:{period_end:'2024-12-31'}}};
 for(const revenue of ['Revenues','RevenueFromContractWithCustomerExcludingAssessedTax','SalesRevenueNet'])
 for(const cost of ['CostOfRevenue','CostOfGoodsAndServicesSold','CostOfGoodsSold']){
  const tags={revenue:'us-gaap:'+revenue,cost:'us-gaap:'+cost};
  expect(selectors.gp_prior_period_or_mixed_basis({...gp,...tags,reportDate:'2024-12-31'})).toBe(!sameGrossProfitBasis(tags.revenue,tags.cost));
  expect(selectors.gp_prior_period_or_mixed_basis({...gp,...tags,reportDate:'2025-12-31'})).toBe(true);
 }
 expect(selectors.gp_prior_period_or_mixed_basis({...gp,dataset:'facts.cn',reportDate:'2025-12-31'})).toBe(false);
});
it('requires a later successful retrieval of the same vendor request',()=>{
 const vendor={...row,dataset:'vendor.gildata.fixture',reason_code:'parse_failed'};
 expect(selectors.vendor_key_later_succeeded({...vendor,laterSuccess:true})).toBe(true);
 expect(selectors.vendor_key_later_succeeded(vendor)).toBe(false);
});

it('rejects an unrelated selector context even when the payload looks valid',()=>{
 expect(selectors.us_nonstandard_period({...row,dataset:'facts.cn',payload:{key:{period_start:'2025-01-01',period_end:'2025-01-03'}}})).toBe(false);
 expect(selectors.cn_update_flag_pair({...row,payload:{candidates:[{update_flag:1},{update_flag:0}]}})).toBe(false);
});
