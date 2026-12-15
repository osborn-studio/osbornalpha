import {mayServe,type ViewerLevel} from '../sources/audience';
import type {DataDomain} from '../sources/catalog';


const domains:Record<string,DataDomain>={
 financial_fact:'financial_facts',financial_metric:'financial_facts',
 price_bar:'kline_daily',legacy_fill:'kline_daily',macro_observation:'macro_series',macro_snapshot:'macro_series',
};
type Entry={kind:string;origin?:{adapter?:string};ref:unknown};
export function visibleInputs<T extends {inputs:Entry[]}>(row:T,viewer:ViewerLevel){
 if(viewer==='admin')return row;
 const inputs=row.inputs.filter(i=>{
  const adapter=i.origin?.adapter;
  if(!adapter)return false;
  // Frozen macro_workbench inputs contain no retrieval adapter. A series
  // can have both legacy and official vintages, so never infer permission
  // for a frozen value from today's series definition.
  return mayServe(adapter,domains[i.kind],viewer);
 });
 return {...row,inputs};
}
