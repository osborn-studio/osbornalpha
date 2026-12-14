import {reconciliationCounts} from '../dashboard-blocks';
import {type TableClient} from '../../db/table-client';
import {evalStore,RUNS} from '../../evals/store';
import {registryFreshness} from '../freshness';
import {dualSourceRuler} from './dual-source-ruler';
import {freshnessRuler} from './freshness-ruler';
import {goldRuler} from './gold-ruler';
import {placeholderRuler} from './placeholders';
import {quarantineRuler} from './quarantine-ruler';
import {recentUnresolvedSince} from './snapshot';
import {reasonStats} from '../disposition/rules';
import {RULERS,unmeasured,type RulerId,type RulerReading} from './types';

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
 // fact_sync_scope is keyed by (issuer_id, market). Coverage metadata is optional.
 const [[cycle],universe]=await Promise.all([
  client.select('dq_reconcile_cycles',{pair},latest),
  client.count('fact_sync_scope',{market:'US'}).catch(()=>null),
 ]);
 if(!cycle)return dualSourceRuler([],0,universe);
 const counts=(await reconciliationCounts(client,String(cycle.cycle_id))).get(pair);
 if(!counts)return dualSourceRuler([],0,universe);
 const {matched,failed:mismatched,unlinked,notCompared}=counts;
 return dualSourceRuler([{pair,market:'US',matched,mismatched,unlinked,notCompared,measuredAt:String(cycle.finished_at)}],counts.coveredIssuers??null,universe);
}

async function readQuarantine(client:TableClient,now:Date){
 const stats=await reasonStats(client,now);
 return quarantineRuler(stats.map(s=>({dataset:s.dataset,reason:s.reason_code,open:s.open,issuers:s.issuers,
  oldestAt:s.oldest_at,over14d:s.over_14d,approved:s.approved})),now);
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
