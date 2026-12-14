import {unmeasured,type RulerReading} from './types';

export interface ReasonStats{
 dataset:string;reason:string;open:number;oldestAt:string;over14d:number;approved:boolean;
}
export function quarantineRuler(stats:ReasonStats[],now=new Date()):RulerReading{
 let open=0,over_14d=0,reasons_without_rule=0;
 for(const s of stats){
  open+=s.open;over_14d+=s.over14d;
  if(s.open&&!s.approved)reasons_without_rule++;
 }
 return {...unmeasured('quarantine',{open,over_14d,reasons_without_rule,reasons:stats}),
  measuredAt:now.toISOString(),value:over_14d,status:over_14d||reasons_without_rule?'fail':'pass'};
}
