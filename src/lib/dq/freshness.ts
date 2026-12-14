// Stored status is a write-time snapshot. Registered reads always use the current policy.
import {BROKER_PUBLIC_FLAG,DATASETS,DQ_DATASET_INVENTORY,type DatasetPolicy} from './datasets';
import {selectAll} from '../db/table-client';
import type {Row,TableClient} from '../db/table-client';

export type Cadence='daily'|'weekly'|'monthly'|'quarterly'|'event';
export type RunOutcome=
 | {kind:'ok';detail?:unknown}
 | {kind:'checked';detail?:unknown}
 | {kind:'error';note:string;detail?:unknown};
type AttemptInput={cadence:Cadence;now?:Date}&(RunOutcome|{ok:boolean;detail?:Record<string,unknown>});
type StoredStatus='fresh'|'stale'|'error'|'missing';
export type FreshStatus='fresh'|'stale'|'error'|'never_ok'|'review_due'|'one_off'|'disabled'|'not_started';
export type FreshnessStatus=FreshStatus|'missing';
const DAY=86_400_000;
const WINDOW_MS:Record<Cadence,number|null>={daily:1*DAY,weekly:7*DAY,monthly:31*DAY,quarterly:92*DAY,event:null};
// Daily grace of 2d lets a weekday-only feed survive a weekend (Fri ok -> Mon is 3d <= 1d+2d); weekly
// (reconcile cycles, spec 3 §3.1) gets the same 2d so one late cron run does not flip it to stale.
const GRACE_MS:Record<Cadence,number>={daily:2*DAY,weekly:2*DAY,monthly:3*DAY,quarterly:3*DAY,event:0};
export const CADENCES:readonly Cadence[]=['daily','weekly','monthly','quarterly','event'];

const validDate=(d:unknown):d is Date=>d instanceof Date&&Number.isFinite(d.getTime());

export function computeFreshness(input:{cadence:Cadence;lastOkAt:Date|null;consecutiveErrors:number;now:Date}):StoredStatus{
 if(!validDate(input.now))throw new Error('invalid_now');
 const lastOkAt=validDate(input.lastOkAt)?input.lastOkAt:null;
 if(input.consecutiveErrors>=2)return 'error';
 if(!lastOkAt)return 'missing';
 const window=WINDOW_MS[input.cadence];
 if(window===null)return 'fresh';
 const age=input.now.getTime()-lastOkAt.getTime();
 return age<=window+GRACE_MS[input.cadence]?'fresh':'stale';
}

/**
 * Records one producer attempt as a read-then-upsert. Assumes a single producer per dataset:
 * concurrent attempts for the same dataset can lose a consecutive_errors increment.
 */
export async function recordAttempt(client:TableClient,dataset:string,input:AttemptInput):Promise<StoredStatus>{
 if(typeof dataset!=='string'||dataset.length<1||dataset.length>64)throw new Error('invalid_dataset');
 if(!CADENCES.includes(input.cadence))throw new Error('invalid_cadence');
 const now=input.now??new Date();
 if(!validDate(now))throw new Error('invalid_now');
 const existing=(await client.select('dq_freshness',{dataset}))[0];
 const storedOk=existing?.last_ok_at?new Date(existing.last_ok_at as string):null;
 const prevOk=validDate(storedOk)?storedOk:null; // unparseable stored value is dropped, not re-written
 const prevErrors=Number(existing?.consecutive_errors??0);
 const outcome='kind' in input?input:input.ok?{kind:'ok'}:{kind:'error',note:errorNote(input.detail)};
 const stamp=now.toISOString();
 if(outcome.kind==='checked'&&existing){
  await client.update('dq_freshness',{dataset},{last_checked_at:stamp,last_attempt_at:stamp});
  return computeFreshness({cadence:input.cadence,lastOkAt:prevOk,consecutiveErrors:prevErrors,now});
 }
 const detail=input.detail&&typeof input.detail==='object'&&!Array.isArray(input.detail)?input.detail:{};
 const consecutiveErrors=outcome.kind==='error'?prevErrors+1:0;
 const lastOkAt=outcome.kind==='ok'?now:prevOk;
 const status=computeFreshness({cadence:input.cadence,lastOkAt,consecutiveErrors,now});
 await client.upsert('dq_freshness',{
  dataset,expected_cadence:input.cadence,last_ok_at:lastOkAt?.toISOString()??null,last_attempt_at:stamp,
  ...(outcome.kind==='error'?{}:{last_checked_at:stamp}),consecutive_errors:consecutiveErrors,status,updated_at:stamp,
  detail:outcome.kind==='error'&&outcome.note?.trim()?{...detail,last_error:outcome.note}:detail,
 },'dataset');
 return status;
}

type Flags=Record<string,string|undefined>;
interface Attempt{
 last_ok_at:string|null;last_checked_at?:string|null;last_attempt_at?:string|null;
 consecutive_errors:number;detail?:unknown;
}
export interface StoredRow extends Attempt{dataset:string;expected_cadence?:string;status?:string}
export interface FreshRow{
 notStartedReason?:string;notStartedContradicted?:boolean;
 dataset:string;status:FreshStatus;staleDays:number|null;
 lastOkAt:string|null;lastCheckedAt:string|null;lastAttemptAt:string|null;
 consecutiveErrors:number;lastErrorNote:string|null;
 unscheduled:boolean;singleHost:boolean;policy:DatasetPolicy;
}

function enabled({dataset,enabledBy}:DatasetPolicy,flags:Flags){
 if(!enabledBy)return true;
 const value=flags[enabledBy];
 // facts-sync opts out, whereas the CN reconcile route opts in.
 if(dataset===DATASETS.facts('CN'))return value!=='0';
 return value==='1'||(enabledBy.startsWith('DOCUMENTS_')&&value==='true');
}
function errorNote(detail:unknown):string|null{
 const d=detail as Record<string,unknown>|null;
 for(const v of [d?.last_error,d?.error,d?.message,d?.code,d?.status,detail])if(typeof v==='string'&&v.trim())return v;
 return null;
}
export function evaluateFreshness(policy:DatasetPolicy,row:Attempt|null,now:Date,flags:Flags):FreshRow{
 if(!validDate(now))throw new Error('invalid_now');
 const {dataset,kind,reviewBy,maxAgeDays,singleHost,scheduled}=policy;
 const lastOkAt=row?.last_ok_at&&Number.isFinite(Date.parse(row.last_ok_at))?row.last_ok_at:null;
 const consecutiveErrors=row?.consecutive_errors??0;
 const contradicted=!!policy.notStarted&&row?.last_ok_at!=null;
 const result=(status:FreshStatus,staleDays:number|null=null):FreshRow=>({
  notStartedReason:policy.notStarted,notStartedContradicted:contradicted,
  dataset,status,staleDays,lastOkAt,lastCheckedAt:row?.last_checked_at??null,lastAttemptAt:row?.last_attempt_at??null,
  consecutiveErrors,lastErrorNote:consecutiveErrors>0?errorNote(row?.detail)??'last_attempt_failed':null,unscheduled:!scheduled,singleHost,policy,
 });
 if(!enabled(policy,flags))return result('disabled');
 if(policy.notStarted&&!contradicted)return result('not_started');
 if(kind==='one_off')return result(reviewBy&&now.toISOString().slice(0,10)>reviewBy?'review_due':'one_off');
 if(!lastOkAt)return result('never_ok');
 const overdue=now.getTime()-Date.parse(lastOkAt)-(maxAgeDays??0)*DAY;
 if(overdue>0)return result('stale',Math.floor(overdue/DAY));
 return result(consecutiveErrors>=2?'error':'fresh');
}
export function evaluateAll(rows:StoredRow[],now:Date,flags:Flags):FreshRow[]{
 const byDataset=new Map(rows.map(r=>[r.dataset,r]));
 return DQ_DATASET_INVENTORY.map(({policy})=>evaluateFreshness(policy,byDataset.get(policy.dataset)??null,now,flags));
}

const timestamp=(v:unknown)=>typeof v==='string'?v:null;
function stored(r:Row):StoredRow{
 return {dataset:String(r.dataset),last_ok_at:timestamp(r.last_ok_at),last_checked_at:timestamp(r.last_checked_at),
  last_attempt_at:timestamp(r.last_attempt_at),consecutive_errors:Number(r.consecutive_errors??0),detail:r.detail};
}

async function readFlags(client:TableClient):Promise<Flags>{
 const [settings]=await client.select('broker_research_settings',{id:1}).catch(()=>[]);
 return {...process.env,[BROKER_PUBLIC_FLAG]:settings?.public_enabled===true?'1':'0'};
}

/** Admin lists include unattempted datasets. Keep the snapshot only for the dashboard's drift comparison. */
export async function registryFreshness(client:TableClient,now=new Date()){
 const [rows,flags]=await Promise.all([
  selectAll(client,'dq_freshness',{},'dataset'),
  readFlags(client),
 ]);
 const snapshots=new Map(rows.map(r=>[r.dataset,String(r.status)]));
 return evaluateAll(rows.map(stored),now,flags).map(r=>({...r,stored_status:snapshots.get(r.dataset)??'—',
  expected_cadence:r.policy.cadence??r.policy.kind,last_ok_at:r.lastOkAt,last_attempt_at:r.lastAttemptAt,consecutive_errors:r.consecutiveErrors}));
}

/** Existing scoped and non-admin callers only request persisted rows, including legacy unregistered datasets. */
export async function freshnessOf(client:TableClient,now=new Date(),dataset?:string):Promise<(Row&{stored_status:string;status:FreshnessStatus})[]>{
 const rows=dataset===undefined?await selectAll(client,'dq_freshness',{},'dataset'):await client.select('dq_freshness',{dataset});
 const flags=rows.some(r=>r.dataset===DATASETS.brokerResearch)?await readFlags(client):process.env;
 return rows.map(r=>{
  const policy=DQ_DATASET_INVENTORY.find(e=>e.dataset===r.dataset)?.policy;
  const status=policy?evaluateFreshness(policy,stored(r),now,flags).status
   :CADENCES.includes(r.expected_cadence as Cadence)?computeFreshness({cadence:r.expected_cadence as Cadence,
    lastOkAt:r.last_ok_at?new Date(String(r.last_ok_at)):null,consecutiveErrors:Number(r.consecutive_errors??0),now}):'error';
  return {...r,stored_status:String(r.status),status};
 });
}
