// src/lib/judgments/track-record/summary.ts
import type {TrCounts,TrGroup,TrRatio,TrUnit} from './types';

export const THRESHOLD_N_DECIDED=20;
const round6=(x:number)=>Math.round(x*1e6)/1e6;

export function wilson95(k:number,n:number):{low:number;high:number}{
 const z=1.959963984540054,p=k/n;
 const center=p+z*z/(2*n);
 const radius=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n);
 const scale=1+z*z/n;
 return {low:round6(Math.max(0,(center-radius)/scale)),high:round6(Math.min(1,(center+radius)/scale))};
}

function group(units:TrUnit[],scope:TrGroup['scope'],subject_key:string|null,year:string|null):TrGroup{
 const counts:TrCounts={held:0,not_held:0,void:0,withdrawn:0,pending:0,overdue:0,abstained:0,total:units.length,n_decided:0};
 const classes=new Map<string,number>();
 let missing=false,largest=0;
 for(const {status,realized_class} of units){
  counts[status]++;
  if(status!=='held'&&status!=='not_held')continue;
  if(!realized_class){missing=true;continue;}
  const frequency=(classes.get(realized_class)??0)+1;
  classes.set(realized_class,frequency);
  largest=Math.max(largest,frequency);
 }
 counts.n_decided=counts.held+counts.not_held;
 const {held,n_decided}=counts;
 let ratio:TrRatio|null=null;
 if(n_decided>=THRESHOLD_N_DECIDED){
  const {low,high}=wilson95(held,n_decided);
  ratio={held_share:round6(held/n_decided),wilson_low:low,wilson_high:high,
   baseline_share:missing?null:round6(largest/n_decided)};
 }
 return {scope,subject_key,year,counts,ratio};
}

function partition(units:TrUnit[],keyOf:(unit:TrUnit)=>string){
 const buckets=new Map<string,TrUnit[]>();
 for(const unit of units){
  const key=keyOf(unit);
  const bucket=buckets.get(key)??[];
  bucket.push(unit);
  buckets.set(key,bucket);
 }
 return [...buckets].sort(([a],[b])=>a<b?-1:a>b?1:0);
}

export function summarize(units:TrUnit[]):TrGroup[]{
 const yearOf=(u:TrUnit)=>u.reference_period.slice(0,4);
 const subjects=partition(units,u=>u.subject_key);
 const groups=[group(units,'all',null,null)];
 for(const [key,rows] of subjects)groups.push(group(rows,'subject',key,null));
 for(const [year,rows] of partition(units,yearOf).reverse())groups.push(group(rows,'year',null,year));
 for(const [key,rows] of subjects){
  for(const [year,subset] of partition(rows,yearOf).reverse())groups.push(group(subset,'subject_year',key,year));
 }
 return groups;
}
