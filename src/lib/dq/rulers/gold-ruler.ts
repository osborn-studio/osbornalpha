import type {Summary} from '../../evals/types';
import {DAY,unmeasured,type RulerReading} from './types';

interface GoldRun{
 finished_at:string|null;
 summary:{population:number;correctness:Pick<Summary['correctness'],'pass'>;coverage:Pick<Summary['coverage'],'evaluated'>};
}
export function goldRuler(run:GoldRun|null,now=new Date()):RulerReading{
 if(!run?.finished_at)return unmeasured('gold');
 const {population:denominator,correctness:{pass:numerator},coverage:{evaluated}}=run.summary;
 const notCompared=denominator-evaluated,measuredAt=run.finished_at;
 const stale=now.getTime()-Date.parse(measuredAt)>9*DAY;
 return {...unmeasured('gold',{not_compared:notCompared}),measuredAt,numerator,denominator,
  value:denominator?numerator/denominator:null,
  status:!denominator?'unmeasured':stale?'stale':numerator===denominator&&!notCompared?'pass':'fail'};
}
