import {DATASETS} from '../datasets';
import {callRpc,selectAll,type TableClient} from '../../db/table-client';
import {selectors} from './selectors';

export class InvalidDisposition extends Error{}
export function draft(input:unknown){
 if(!input||typeof input!=='object')throw new InvalidDisposition();
 const {dataset,reason_code,selector_id,action,rationale,selector_params={}}=input as Record<string,unknown>;
 if(typeof dataset!=='string'||!dataset.trim()||dataset.length>64||typeof reason_code!=='string'||!reason_code.trim()||reason_code.length>64||
  typeof rationale!=='string'||!rationale.trim()||typeof selector_id!=='string'||!Object.hasOwn(selectors,selector_id)||
  typeof action!=='string'||!['auto_close_on_pass','adopt_candidate','accept','reject'].includes(action)||
  !selector_params||typeof selector_params!=='object'||Array.isArray(selector_params))throw new InvalidDisposition();
 const {candidate_index}=selector_params as Record<string,unknown>;
 if(action==='adopt_candidate'){
  if(reason_code!=='ambiguous_value'||(dataset!==DATASETS.facts('US')&&dataset!==DATASETS.facts('CN'))||typeof candidate_index!=='number'||
    !Number.isSafeInteger(candidate_index)||candidate_index<0||candidate_index>2147483647||Object.keys(selector_params).length!==1)throw new InvalidDisposition();
 }else if(Object.keys(selector_params).length)throw new InvalidDisposition();
 return {dataset,reason_code,selector_id,action,rationale:rationale.trim(),selector_params};
}

export interface ReasonSummary{dataset:string;reason_code:string;open:number;issuers:number;oldest_at:string;over_14d:number;approved:boolean}
export async function reasonStats(client:TableClient,now=new Date()){
 return await callRpc(client,'dq_disposition_stats',{p_now:now.toISOString()}) as ReasonSummary[];
}
export async function listDispositions(client:TableClient){
 const [reasons,rules]=await Promise.all([reasonStats(client),selectAll(client,'dq_disposition_rules',{},'rule_id')]);
 return {reasons,rules:rules.sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)))};
}
