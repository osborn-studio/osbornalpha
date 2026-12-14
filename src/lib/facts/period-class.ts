// Storage and filing detail can represent periods outside the published formula vocabulary.
import {classifyDuration,daysBetween} from './classify';
import type {Duration,FactRow} from './types';

export type PeriodClass=Duration|'NONSTANDARD';
export type Disclosed<T>=Omit<T,'duration'>&{duration:PeriodClass};
export type DisclosedFact=Disclosed<FactRow>;
export const standardPeriod=<T extends {duration:PeriodClass}>(r:T):r is T&{duration:Duration}=>r.duration!=='NONSTANDARD';

export function classifyPeriod(start:string|null,end:string):PeriodClass|'odd'{
 const band=classifyDuration(start,end);
 if(band!=='odd'||start===null)return band;
 const days=daysBetween(start,end);
 return days!==null&&days>=1&&days<=400?'NONSTANDARD':'odd';
}
