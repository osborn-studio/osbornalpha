import {mayServe,type ViewerLevel} from '../sources/audience';
import type {DataDomain} from '../sources/catalog';
import {seriesAllowed} from '../macro/audience';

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
  if(adapter==='macro_workbench'&&i.kind==='macro_observation'){
   const series=(i.ref as {series_id?:string}|null)?.series_id;
   return !!series&&seriesAllowed(series,viewer);
  }
  return mayServe(adapter,domains[i.kind],viewer);
 });
 return {...row,inputs};
}
