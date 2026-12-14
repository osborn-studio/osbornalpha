// The viewer read and the count-only replay must apply identical limits and freshness checks.
import {lineageRevsEqual} from './db';
import {DERIVE_CONCEPTS,FORMULA_VERSION,deriveLineageMetrics} from './derive';
import {standardPeriod} from './period-class';
import {lineageFilings} from './public-route';
import {FactsDbError} from './types';
import type {Duration,FactRow,FactsDb,LineageConflict,Market,MetricRow} from './types';

type Page = {lineage:string[];market:Market;from?:string;to?:string;limit:number};
export type FactsQuery = Page & {kind:'facts';concepts?:string[];factIds?:string[];asOf:string;durations?:Set<string>;history:boolean};
export type MetricsQuery = Page & {kind:'metrics';target:string;today:string;asOf?:string;metrics?:string[]};

export async function factsPage(db:FactsDb,q:FactsQuery){
  const {lineage,market}=q;
  const members=new Set(lineage);
  let rows:FactRow[],truncated=false,conflicts:LineageConflict[]=[];
  const filings=await lineageFilings(db,lineage,market);   // published only, before any use
  const publishedIds=new Set(filings.map(f=>f.filing_id));
  if(q.factIds){
   rows=(await db.factsByIds(q.factIds)).filter(r=>r.status==='ok'&&standardPeriod(r)&&members.has(r.issuer_id)&&r.market===market&&publishedIds.has(r.filing_id));
  }else{
   // durations are applied BEFORE the natural-key limit: read without the limit (the 10,000-row cap still
   // applies → truncated), filter, then keep the first `limit` natural keys (rows arrive grouped by key in rank order).
   const env=await db.readFactsLineage(lineage,market,{concepts:q.concepts!,asOf:q.asOf,from:q.from,to:q.to,history:q.history,limit:q.durations?undefined:q.limit});
   truncated=env.truncated;rows=env.rows;conflicts=env.conflicts;
   if(q.durations){
    const kept=new Set<string>();
    rows=rows.filter(r=>{
     if(!q.durations!.has(r.duration as Duration))return false;
     const k=[r.concept,r.period_start??'',r.period_end,r.consolidation,r.unit].join('|');
     if(!kept.has(k)){if(kept.size>=q.limit)return false;kept.add(k);}
     return true;
    });
   }
  }
  return {rows,filings,truncated,conflicts};
}

export async function metricsPage(db:FactsDb,q:MetricsQuery){
  const {target,lineage,market,today,asOf,metrics,from,to,limit}=q;
  let rows:MetricRow[],truncated=false,stale=false,conflicts:LineageConflict[]=[];
  if(asOf===undefined){
   const before=await db.stateRevs(lineage,market);
   try{
    rows=await db.metricsOfIssuer(target,market,FORMULA_VERSION);
    // conflicts withheld from current values, read inside the same before/after bracket
    // limit:1 — the clash CTE ignores p_limit, so conflicts are complete; this read's `truncated` is not the response's (rows come from the metrics table)
    const env=await db.readFactsLineage(lineage,market,{concepts:[...DERIVE_CONCEPTS[market]],asOf:today,limit:1});
    conflicts=env.conflicts;
   }catch(e){if(e instanceof FactsDbError&&e.message==='metrics_unstable'){rows=[];stale=true;}else throw e;}
   if(!stale){   // the guard runs for an empty read too: a lineage or rev that moved during it is stale, never an empty answer
    const lineageAfter=await db.lineageOf(target);
    const after=await db.stateRevs(lineageAfter,market);
    if(lineageAfter.join(',')!==lineage.join(',')||!lineageRevsEqual(before,after)||rows.some(m=>!lineageRevsEqual(m.based_on_lineage,before))){rows=[];conflicts=[];stale=true;}
   }
  }else{
   const env=await db.readFactsLineage(lineage,market,{concepts:[...DERIVE_CONCEPTS[market]],asOf,history:true});
   truncated=env.truncated;conflicts=env.conflicts;
   rows=truncated?[]:deriveLineageMetrics(env.rows,target,lineage,{market,asOf,basedOn:env.stateRevs});
  }
  const wanted=metrics?new Set(metrics):null;
  rows=rows.filter(m=>(!wanted||wanted.has(m.metric))&&(from===undefined||m.period_end>=from)&&(to===undefined||m.period_end<=to)).slice(0,limit);
  const filings=rows.length?await lineageFilings(db,lineage,market):[];
  return {rows,filings,truncated,stale,conflicts};
}
