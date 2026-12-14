import {unmeasured,type RulerReading} from './types';

export interface PairCounts{
 pair:string;market:'US'|'CN';matched:number;mismatched:number;unlinked:number;notCompared:number;measuredAt:string;
}
export function dualSourceRuler(pairs:PairCounts[],coveredIssuers:number|null=null,usUniverse:number|null=null):RulerReading{
 const us=pairs.filter(p=>p.market==='US');
 let numerator=0,mismatched=0,unlinked=0,notCompared=0,measuredAt:string|null=null;
 for(const p of us){
  numerator+=p.matched;mismatched+=p.mismatched;unlinked+=p.unlinked;notCompared+=p.notCompared;
  if(!measuredAt||Date.parse(p.measuredAt)>Date.parse(measuredAt))measuredAt=p.measuredAt;
 }
 const denominator=numerator+mismatched;
 return {...unmeasured('dual_source',{covered_issuers:coveredIssuers,us_universe:usUniverse,pairs:us,cn:'no_second_source',unlinked,not_compared:notCompared}),
  numerator,denominator,measuredAt,value:denominator?numerator/denominator:null,
  status:!denominator?'unmeasured':mismatched||unlinked?'fail':'pass'};
}
