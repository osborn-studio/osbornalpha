import type {TrendPoint} from './rulers/snapshot';
import type {FreshRow} from './freshness';
import {DAY} from './rulers/types';

// src/lib/dq/dashboard-view.ts
// Pure view rules for the /admin/dq panels (spec §7.2), kept out of the client component so they are
// unit-tested (the repo has no component-test setup: vitest runs src/**/*.test.ts in node). Tones are
// existing tokens only (text-danger / text-warn / text-text-muted / text-text-dim); no new colours.
export type Tone=''|'text-danger'|'text-warn'|'text-text-dim'|'text-text-muted'|'text-text-muted italic';
const DISCLOSURE_TONE:Record<string,Tone>={overdue:'text-danger',filed_not_ingested:'text-warn',unknown_upstream:'text-text-muted italic',pending:'text-text-dim',received_late:'text-warn',received:''};
export const disclosureTone=(state:string):Tone=>DISCLOSURE_TONE[state]??'text-text-dim';
/** Whole days past the due date for an overdue row; null otherwise (never for estimated / no_rule rows). */
export function overdueDays(row:{disclosure_state?:unknown;due_date?:unknown},today:string):number|null{
 if(row.disclosure_state!=='overdue'||typeof row.due_date!=='string')return null;
 const d=Math.round((Date.parse(`${today}T00:00:00Z`)-Date.parse(`${row.due_date}T00:00:00Z`))/86_400_000);
 return Number.isFinite(d)&&d>0?d:null;
}
export const sumByMarket=(b:{US:number;CN:number}|undefined)=>b?b.US+b.CN:0;

/** Claims panel: what the accept control does for a row. */
export type ClaimMode='accept'|'amend'|'sql_only';
export const claimMode=(op:unknown):ClaimMode=>op==='legacy'?'sql_only':op==='evidence_only'?'amend':'accept';

export interface AmendForm{op:'backdate_window'|'close_security';issuerId:string;ticker:string;validFrom:string;date:string;method:string}
export const AMEND_METHODS={backdate_window:['listing_date','ticker_change','curated'],close_security:['delisting','ticker_change','curated']} as const;
const ISO=/^\d{4}-\d{2}-\d{2}$/;
/** POST /api/admin/dq/claims/[id] body for an evidence_only acceptance (spec §4.2.1 target/params per op), or an error key. */
export function amendBody(f:AmendForm):{ok:true;body:{status:'accepted';amend:{op:AmendForm['op'];target:{issuer_id:string;ticker:string;valid_from:string};params:Record<string,string>}}}|{ok:false;error:'amend_security'|'amend_date'|'amend_method'}{
 if(!f.ticker||!ISO.test(f.validFrom))return {ok:false,error:'amend_security'};
 if(!ISO.test(f.date))return {ok:false,error:'amend_date'};
 if(!(AMEND_METHODS[f.op] as readonly string[]).includes(f.method))return {ok:false,error:'amend_method'};
 const params:Record<string,string>=f.op==='backdate_window'?{new_valid_from:f.date,valid_from_method:f.method}:{valid_to:f.date,valid_to_method:f.method};
 return {ok:true,body:{status:'accepted',amend:{op:f.op,target:{issuer_id:f.issuerId,ticker:f.ticker,valid_from:f.validFrom},params}}};
}
/** The suggested op stored by the producer (params.suggested_op), defaulting to backdate_window. */
export const suggestedOp=(detail:unknown):AmendForm['op']=>{
 const op=(detail as {params?:{suggested_op?:unknown}}|null)?.params?.suggested_op;
 return op==='close_security'?'close_security':'backdate_window';
};

/** Quarantine inline interactions (spec §7.2): which control a row shows. */
export type QuarantineControl={kind:'candidates';options:{index:number;label:string}[]}|{kind:'lineage';options:{factId:string;label:string}[]}|{kind:'restore';enabled:boolean;reason:'passing'|'not_passing'|'no_result'|'inputs_changed'|'unchecked'}|{kind:'plain'};
const str=(v:unknown)=>v===null||v===undefined?'—':String(v);
export function quarantineControl(row:{reason_code?:unknown;payload?:unknown;detail?:unknown;restorable?:unknown;restorable_checked?:unknown}):QuarantineControl{
 const payload=(row.payload??{}) as Record<string,unknown>;
 if(row.reason_code==='ambiguous_value'&&Array.isArray(payload.candidates))
  return {kind:'candidates',options:(payload.candidates as Record<string,unknown>[]).map((c,index)=>({index,label:`${str(c.value)} ${str(c.unit)} · ${str(c.sourceConcept)} · ${str(c.filingRef)}`}))};
 if(row.reason_code==='lineage_conflict'&&Array.isArray(payload.fact_ids)){
  const values=Array.isArray(payload.values)?payload.values as Record<string,unknown>[]:[];
  return {kind:'lineage',options:(payload.fact_ids as unknown[]).map((id,i)=>{const v=values.find(x=>x.fact_id===id)??values[i]??{};return {factId:String(id),label:`${str(v.value)} · ${str(v.issuer_id)} · ${str(v.filing)}`};})};
 }
 if(row.reason_code==='reconcile_mismatch'){
  const latest=((row.detail??{}) as {latest_result?:{passed?:unknown}}).latest_result;
  if(!latest)return {kind:'restore',enabled:false,reason:'no_result'};
  if(latest.passed!==true)return {kind:'restore',enabled:false,reason:'not_passing'};
  // restorable_checked:false = over the per-load live-check cap (or no hash wiring): the row was NOT checked, so never claim its inputs changed
  if(row.restorable_checked===false&&row.restorable!==true)return {kind:'restore',enabled:false,reason:'unchecked'};
  // server-computed (loadDqDashboard): passed AND latest inputs_hash === inputsHashNow(row)
  return row.restorable===true?{kind:'restore',enabled:true,reason:'passing'}:{kind:'restore',enabled:false,reason:'inputs_changed'};
 }
 return {kind:'plain'};
}
/** POST /api/admin/dq/quarantine/[id] body for an accept with a selection (spec §4.4, §4.6). */
export function quarantineAcceptBody(c:QuarantineControl,choice:number|string|null):{status:'resolved_accept';chosen_candidate_index?:number;keep_fact_id?:string}|null{
 if(c.kind==='candidates'){if(typeof choice!=='number'||!c.options.some(o=>o.index===choice))return null;return {status:'resolved_accept',chosen_candidate_index:choice};}
 if(c.kind==='lineage'){if(typeof choice!=='string'||!c.options.some(o=>o.factId===choice))return null;return {status:'resolved_accept',keep_fact_id:choice};}
 if(c.kind==='restore'&&!c.enabled)return null;
 return {status:'resolved_accept'};
}

/** Which buttons a quarantine row shows and the POST body each sends (null body = disabled). Reject is always last. */
export type QuarantineActionId='adopt'|'keep'|'acknowledge'|'accept'|'restore'|'reject';
export interface QuarantineAction{id:QuarantineActionId;body:Record<string,unknown>|null;reason?:string}
export function quarantineActions(c:QuarantineControl,choice:number|string|null):QuarantineAction[]{
 const reject:QuarantineAction={id:'reject',body:{status:'resolved_reject'}};
 switch(c.kind){
  case 'candidates':return [{id:'adopt',body:quarantineAcceptBody(c,choice)},{id:'acknowledge',body:{status:'resolved_accept'}},reject];
  case 'lineage':return [{id:'keep',body:quarantineAcceptBody(c,choice)},reject];
  case 'restore':return [{id:'restore',body:quarantineAcceptBody(c,null),reason:c.reason},reject];
  default:return [{id:'accept',body:{status:'resolved_accept'}},reject];
 }
}
/** Page notice for a successful quarantine POST: the restore note lives in detail.restore_note (top-level tolerated). */
export function successNoticeCode(body:unknown):'no_rows_promoted'|null{
 const b=(body??{}) as {detail?:{restore_note?:unknown};restore_note?:unknown};
 return (b.detail?.restore_note??b.restore_note)==='no_rows_promoted'?'no_rows_promoted':null;
}
/** Code of a 409 body: detail.restore_note, top-level restore_note, error, then outcome. */
export function conflictCode(body:unknown):string|null{
 const b=(body??{}) as {detail?:{restore_note?:unknown};restore_note?:unknown;error?:unknown;outcome?:unknown};
 for(const v of [b.detail?.restore_note,b.restore_note,b.error,b.outcome])if(typeof v==='string'&&v!=='')return v;
 return null;
}

export function trendSegments(points:TrendPoint[]){
 const week=(date:string)=>Math.floor((Date.parse(date)/DAY+3)/7);
 const segments:string[][]=[];
 let previous:number|undefined;
 const end=points.length?week(points[points.length-1].date):0;
 for(const p of points){
  if(p.value===null||p.status==='unmeasured')continue;
  const w=week(p.date);
  if(previous===undefined||w!==previous+1)segments.push([]);
  segments[segments.length-1].push(`${158-(end-w)*22},${4+22*(1-p.value)}`);
  previous=w;
 }
 return segments;
}
export function needsReview(r:FreshRow){
 return r.status!=='disabled'&&r.status!=='not_started'&&(r.status!=='fresh'&&r.status!=='one_off'||r.unscheduled||!!r.lastErrorNote);
}
