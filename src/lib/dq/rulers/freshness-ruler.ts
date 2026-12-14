import type {FreshRow,FreshStatus} from '../freshness';
import {DAY,unmeasured,type RulerReading} from './types';

export function freshnessRuler(rows:FreshRow[],now:Date,unresolvedSince:Record<string,string>={}):RulerReading{
 const counts:Record<FreshStatus,number>={fresh:0,stale:0,error:0,never_ok:0,review_due:0,one_off:0,disabled:0,not_started:0};
 const notStarted:{dataset:string;reason:string}[]=[];
 let unresolved=0;
 for(const {dataset,status,staleDays,policy,lastOkAt,notStartedReason} of rows){
  counts[status]++;
  if(status==='not_started')notStarted.push({dataset,reason:notStartedReason!});
  if(status!=='stale'&&status!=='error'&&status!=='never_ok')continue;
  const since=Date.parse(unresolvedSince[dataset]);
  const overdue=status==='stale'&&lastOkAt&&policy.maxAgeDays!=null
   ?now.getTime()-Date.parse(lastOkAt)-policy.maxAgeDays*DAY:(staleDays??0)*DAY;
  if(overdue>3*DAY||now.getTime()-since>3*DAY)unresolved++;
 }
 const denominator=rows.length-counts.disabled-counts.one_off-counts.not_started,numerator=counts.fresh;
 const by_dataset=Object.fromEntries(rows.map(r=>[r.dataset,r.status]));
 return {...unmeasured('freshness',{counts,by_dataset,not_started:counts.not_started,not_started_datasets:notStarted,unresolved_over_3d:unresolved}),numerator,denominator,
  measuredAt:now.toISOString(),value:denominator?numerator/denominator:null,
  status:!denominator?'unmeasured':counts.stale||counts.error||counts.never_ok||counts.review_due?'fail':'pass'};
}
