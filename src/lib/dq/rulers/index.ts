import {selectAll,TableError,type TableClient} from '../../db/table-client';
import {evalStore,RUNS} from '../../evals/store';
import {registryFreshness} from '../freshness';
import {dualSourceRuler} from './dual-source-ruler';
import {freshnessRuler} from './freshness-ruler';
import {goldRuler} from './gold-ruler';
import {placeholderRuler} from './placeholders';
import {quarantineRuler,type ReasonStats} from './quarantine-ruler';
import {recentUnresolvedSince} from './snapshot';
import {DAY,RULERS,unmeasured,type RulerId,type RulerReading} from './types';

export {dualSourceRuler,freshnessRuler,goldRuler,placeholderRuler,quarantineRuler};
export type {RulerId,RulerReading,RulerStatus} from './types';

const latest={orderBy:'finished_at',desc:true,limit:1,gte:{finished_at:'1970-01-01'}};

async function readGold(client:TableClient,now:Date){
 const [row]=await client.select(RUNS,{kind:'official_reconciliation',mode:'report'},latest);
 if(!row)return goldRuler(null,now);
 const run=await evalStore(client).getRun(String(row.run_id));
 if(!run||!run.summary.correctness||!run.summary.coverage)throw new Error('missing_gold_summary');
 const {population,correctness,coverage}=run.summary;
 return goldRuler({finished_at:run.finished_at,summary:{population,correctness,coverage}},now);
}

async function readDual(client:TableClient){
 const pair='us.companyfacts_vs_ixbrl';
 const [cycle]=await client.select('dq_reconcile_cycles',{pair},latest);
 if(!cycle)return dualSourceRuler([]);
 const match={pair,cycle_id:cycle.cycle_id};
 const count=(filters:Record<string,unknown>)=>client.count('dq_reconciliations',{...match,...filters});
 const [matched,mismatched,unlinked,total]=await Promise.all([
  count({outcome:'compared',passed:true}),count({outcome:'compared',passed:false}),count({outcome:'left_unlinked'}),count({}),
 ]);
 return dualSourceRuler([{pair,market:'US',matched,mismatched,unlinked,notCompared:total-matched-mismatched-unlinked,
  measuredAt:String(cycle.finished_at)}]);
}

async function readQuarantine(client:TableClient,now:Date){
 const rows=await selectAll(client,'dq_quarantine',{status:'open'},'id');
 const key=(r:Record<string,unknown>)=>JSON.stringify([r.dataset,r.reason_code]);
 const approved=new Set<string>();
 if(rows.length){
  try{
   for(const rule of await selectAll(client,'dq_disposition_rules',{status:'approved'},'rule_id'))approved.add(key(rule));
  }catch(error){
   // Until the disposition migration lands, no reason has an approved rule.
   if(!(error instanceof TableError&&['42P01','PGRST205'].includes(error.code??'')))throw error;
  }
 }
 const stats=new Map<string,ReasonStats>();
 for(const row of rows){
  const id=key(row),at=String(row.created_at);
  const s=stats.get(id)??{dataset:String(row.dataset),reason:String(row.reason_code),open:0,oldestAt:at,over14d:0,approved:approved.has(id)};
  s.open++;
  if(Date.parse(at)<Date.parse(s.oldestAt))s.oldestAt=at;
  if(now.getTime()-Date.parse(at)>14*DAY)s.over14d++;
  stats.set(id,s);
 }
 return quarantineRuler([...stats.values()],now);
}

export async function readRulers(client:TableClient,now=new Date()):Promise<RulerReading[]>{
 const readers:Record<RulerId,()=>RulerReading|Promise<RulerReading>>={
  gold:()=>readGold(client,now),dual_source:()=>readDual(client),
  provenance:()=>placeholderRuler('provenance'),calibration:()=>placeholderRuler('calibration'),
  freshness:async()=>{
   const [rows,since]=await Promise.all([registryFreshness(client,now),recentUnresolvedSince(client,now)]);
   return freshnessRuler(rows,now,since);
  },
  quarantine:()=>readQuarantine(client,now),
 };
 return Promise.all(RULERS.map(async id=>{
  try{return await readers[id]();}
  catch{return unmeasured(id,{read_error:true});}
 }));
}
