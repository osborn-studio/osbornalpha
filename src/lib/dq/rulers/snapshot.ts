import {supabaseTableClient,type TableClient} from '../../db/table-client';
import {getAdminSupabase} from '../../supabase/admin';
import {DAY,type RulerId,type RulerReading,type RulerStatus} from './types';

const table='dq_ruler_snapshots';
const admin=()=>supabaseTableClient(getAdminSupabase());
const dateOf=(time:number)=>new Date(time).toISOString().slice(0,10);
const monday=(date:Date)=>Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()-(date.getUTCDay()+6)%7);

export async function writeSnapshots(readings:RulerReading[],date:string,codeVersion:string|null,client:TableClient=admin()){
 const computed_at=new Date().toISOString();
 await Promise.all(readings.map(({ruler,status,value,numerator,denominator,detail})=>client.upsert(table,{
  snapshot_date:date,ruler,status,value,numerator,denominator,detail,computed_at,code_version:codeVersion,
 },'snapshot_date,ruler')));
}

export interface TrendPoint{date:string;value:number|null;status:RulerStatus}
export async function readTrend(ruler:RulerId,weeks=8,client:TableClient=admin(),now=new Date()):Promise<TrendPoint[]>{
 if(!Number.isSafeInteger(weeks)||weeks<1)return [];
 const rows=await client.select(table,{ruler},{orderBy:'snapshot_date',
  gte:{snapshot_date:dateOf(monday(now)-(weeks-1)*7*DAY)},lt:{snapshot_date:dateOf(now.getTime()+DAY)}});
 const points=new Map<number,TrendPoint>();
 for(const row of rows){
  const date=String(row.snapshot_date);
  points.set(monday(new Date(date)),{date,value:row.value===null?null:Number(row.value),status:row.status as RulerStatus});
 }
 return [...points.values()];
}

export async function latestSnapshotAt(client:TableClient){
 const [row]=await client.select(table,{},{orderBy:'computed_at',desc:true,limit:1});
 return row?String(row.computed_at):null;
}

// Only a continuous run of daily observations can establish an error or never-ok age.
export async function recentUnresolvedSince(client:TableClient,now:Date){
 const today=now.getTime();
 const rows=await client.select(table,{ruler:'freshness'},{orderBy:'snapshot_date',desc:true,
  gte:{snapshot_date:dateOf(today-4*DAY)},lt:{snapshot_date:dateOf(today)}});
 const since:Record<string,string>={};
 const active=new Set<string>();
 for(const [i,row] of rows.entries()){
  if(row.snapshot_date!==dateOf(today-(i+1)*DAY))break;
  const statuses=(row.detail as {by_dataset?:Record<string,string>}).by_dataset??{};
  if(i===0)for(const dataset of Object.keys(statuses))active.add(dataset);
  for(const dataset of active){
   if(['stale','error','never_ok'].includes(statuses[dataset]))since[dataset]=String(row.computed_at);
   else active.delete(dataset);
  }
 }
 return since;
}
