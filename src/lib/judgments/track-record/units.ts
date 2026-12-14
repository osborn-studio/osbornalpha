// src/lib/judgments/track-record/units.ts
import type {TrJudgment,TrSettlement,TrUnit,TrUnitsResult,UnitStatus} from './types';

const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;

export function referencePeriodOf(j:TrJudgment):string|null{
 return j.abstained?j.as_of.slice(0,7):j.reference_period||null;
}

export function statusOf(j:TrJudgment,timeline:TrSettlement[],now:string):UnitStatus{
 if(j.abstained)return 'abstained';
 const latest=timeline.reduce<TrSettlement|undefined>((last,s)=>!last||s.seq>last.seq?s:last,undefined);
 if(!latest||latest.kind==='reopened')return j.settle_by&&now>j.settle_by?'overdue':'pending';
 if(latest.kind==='settled')return latest.outcome==='hit'?'held':'not_held';
 return latest.kind;
}

export function buildUnits(judgments:TrJudgment[],settlements:TrSettlement[],now:string):TrUnitsResult{
 const timelines=new Map<string,TrSettlement[]>();
 for(const s of settlements){
  const timeline=timelines.get(s.judgment_id)??[];
  timeline.push(s);
  timelines.set(s.judgment_id,timeline);
 }
 const grouped=new Map<string,TrUnit>();
 const ungrouped:TrJudgment[]=[];
 let retrospective_excluded=0;
 const ordered=[...judgments].sort((a,b)=>cmp(a.registered_at,b.registered_at)||cmp(a.judgment_id,b.judgment_id));
 for(const judgment of ordered){
  if(judgment.retrospective){retrospective_excluded++;continue;}
  const reference_period=referencePeriodOf(judgment);
  if(!reference_period){ungrouped.push(judgment);continue;}
  const {methodology_id,subject_type,subject_key,judgment_id}=judgment;
  const key=[methodology_id,subject_type,subject_key,reference_period].join('|');
  let unit=grouped.get(key);
  if(!unit){
   unit={key,methodology_id,subject_type,subject_key,reference_period,
    status:'abstained',scoring:null,revisions:[],changes:0,realized_class:null};
   grouped.set(key,unit);
  }
  const timeline=(timelines.get(judgment_id)??[]).sort((a,b)=>a.seq-b.seq);
  unit.revisions.push({judgment,timeline,status:statusOf(judgment,timeline,now)});
 }
 const units=[...grouped.values()].sort((a,b)=>cmp(b.reference_period,a.reference_period)||cmp(a.key,b.key));
 for(const unit of units){
  const calls=unit.revisions.filter(r=>!r.judgment.abstained);
  if(!calls.length)continue;
  unit.scoring=calls[0];
  unit.status=unit.scoring.status;
  unit.realized_class=unit.scoring.timeline.filter(s=>s.kind==='settled').at(-1)?.realized_class??null;
  for(let i=1;i<calls.length;i++)if(calls[i].judgment.selected!==calls[i-1].judgment.selected)unit.changes++;
 }
 return {units,retrospective_excluded,ungrouped};
}
