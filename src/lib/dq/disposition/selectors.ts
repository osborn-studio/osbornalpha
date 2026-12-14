import {DATASETS} from '../datasets';
import {currentGrossProfitPeriod} from '../../facts/rules';
import {classifyPeriod} from '../../facts/period-class';
import {sameGrossProfitBasis} from '../../facts/concepts';

// Scope (dataset, reason_code) is bound by the caller. The joined fields below come from
// filings, financial_facts and vendor_retrievals, never from user-supplied rule parameters.
export interface SelectorRow{
 dataset:string;reason_code:string;status:string;
 payload:{key?:{period_start?:string|null;period_end?:string};candidates?:{locator?:string;update_flag?:string|number}[]};
 reportDate?:string|null;revenue?:string;cost?:string;laterSuccess?:boolean;
}
export const selectors={
 all_open_for_reason:r=>r.status==='open',
 cn_update_flag_pair:r=>{
  const c=r.payload.candidates;
  return r.status==='open'&&r.dataset===DATASETS.facts('CN')&&r.reason_code==='ambiguous_value'&&Array.isArray(c)&&c.length===2&&
   c.map(x=>String(x?.update_flag??x?.locator?.match(/(?:^|[,[\s])update_flag=([01])(?=[,\]]|$)/)?.[1])).sort().join(',')==='0,1';
 },
 us_nonstandard_period:r=>{
  const k=r.payload.key;
  return r.status==='open'&&r.dataset===DATASETS.facts('US')&&r.reason_code==='odd_duration'&&!!k?.period_start&&!!k.period_end&&classifyPeriod(k.period_start,k.period_end)!=='odd';
 },
 gp_prior_period_or_mixed_basis:r=>{
  const end=r.payload.key?.period_end;
  return r.status==='open'&&r.dataset===DATASETS.facts('US')&&r.reason_code==='identity_gp'&&!!end&&!!r.reportDate&&
   (!currentGrossProfitPeriod('US',r.reportDate,end)||!!r.revenue&&!!r.cost&&!sameGrossProfitBasis(r.revenue,r.cost));
 },
 vendor_key_later_succeeded:r=>r.status==='open'&&r.dataset.startsWith('vendor.')&&r.laterSuccess===true,
} satisfies Record<string,(r:SelectorRow)=>boolean>;
