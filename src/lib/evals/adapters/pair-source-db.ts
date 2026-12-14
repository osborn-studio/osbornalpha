import {selectAll,type Row,type TableClient} from '../../db/table-client';
import {classifyDuration} from '../../facts/classify';
import type {ObservationSide,PairObservation,PairSource} from '../kinds/dual-source';

function observation(r:Row):PairObservation{
 // usNaturalKey: CIK, accession, concept, start (empty for instants), end, unit.
 const [cik,accn,concept,start,end,...units]=String(r.natural_key).split(':');
 const detail=(r.detail??{}) as Row;
 const side=(name:'left'|'right'):ObservationSide|null=>{
  const value=detail[name+'_value_text']??r[name+'_value'];
  if(value==null)return null;
  const meta=(detail[name]??{}) as Row;
  return {value_text:String(value),fact_id:String(meta.fact_id??''),source_ref:String(meta.document??accn),
   raw_hash:String(meta.raw_hash??meta.sha256??''),available_date:String(meta.available_date??detail.available_date??'')};
 };
 return {key:{issuer:String(r.issuer_id??cik),concept,period_start:start||null,period_end:end,duration:classifyDuration(start||null,end),
  consolidation:'consolidated',unit:units.join(':')},left:side('left'),right:side('right'),upstream_outcome:String(r.outcome)};
}

export function pairSourceDb(client:TableClient):PairSource{
 return {async observations(pair){
  const [latest]=await client.select('dq_reconciliations',{pair},{orderBy:'created_at',desc:true,limit:1,gte:{cycle_id:''}});
  if(!latest)return {rows:[],truncated:false};
  const rows=await selectAll(client,'dq_reconciliations',{pair,cycle_id:latest.cycle_id},'id');
  return {rows:rows.map(observation),truncated:false};
 }};
}
