import type {SupabaseClient} from '@supabase/supabase-js';
import {getAnonSupabase} from '../../supabase/anon';
import {READ_PAGE} from '../db';
import type {DayDigest,Leaf,TrJudgment,TrSettlement} from './types';

export interface HiddenMethod{methodology_id:string;version:string;n_judgments:number;hidden_since:string|null}
export interface Calibration{state:string;n_independent:number;threshold_n:number;computed_at:string}
export interface TrackRecordReads{
 judgments():Promise<TrJudgment[]>;
 settlements():Promise<TrSettlement[]>;
 digests(after:string|null,limit:number):Promise<DayDigest[]>;
 digestWithLeaves(day:string):Promise<{digest:DayDigest;leaves:Leaf[]}|null>;
 hiddenMethods():Promise<HiddenMethod[]>;
 calibration():Promise<Calibration|null>;
}

const DIGEST_COLUMNS='day,seq,n_judgments,n_settlements,leaves_sha256,prev_digest,digest,algorithm_version';
const JUDGMENT_COLUMNS='judgment_id,subject_type,subject_key,methodology_id,methodology_version,as_of,registered_at,retrospective,abstained,abstain_reason,claim,condition,settle_after,settle_by';
const SETTLEMENT_COLUMNS='settlement_id,judgment_id,seq,kind,outcome,realized,reason,actor,settled_at';
type JudgmentRow=Omit<TrJudgment,'selected'|'reference_period'|'condition_text'>&{
 claim:{selected?:string}|null;
 condition:{params?:{reference_period?:string};text?:TrJudgment['condition_text']}|null;
};
type SettlementRow=Omit<TrSettlement,'realized_class'>&{realized:{value:unknown}|null};
const iso=(s:string)=>new Date(s).toISOString();

type Page=PromiseLike<{data:unknown;error:unknown}>;
async function pages<T>(read:(from:number,to:number)=>Page,limit=Infinity):Promise<T[]>{
 const rows:T[]=[];
 while(rows.length<limit){
  const {data,error}=await read(rows.length,Math.min(rows.length+READ_PAGE,limit)-1);
  if(error)throw error;
  const page=data as T[];
  if(!page.length)break;
  rows.push(...page);
 }
 return rows;
}

export function trackRecordReads():TrackRecordReads{
 const anon:SupabaseClient=getAnonSupabase();
 return {
  async judgments(){
   const rows=await pages<JudgmentRow>((from,to)=>anon.from('judgments').select(JUDGMENT_COLUMNS)
    .eq('methodology_id','macro_regime').eq('subject_type','macro_region').order('judgment_id').range(from,to));
   return rows.map(({claim,condition,registered_at,settle_after,settle_by,...row})=>({
    ...row,registered_at:iso(registered_at),settle_after:settle_after===null?null:iso(settle_after),
    settle_by:settle_by===null?null:iso(settle_by),selected:claim?.selected??null,
    reference_period:condition?.params?.reference_period??null,condition_text:condition?.text??null,
   }));
  },
  async settlements(){
   const rows=await pages<SettlementRow>((from,to)=>anon.from('judgment_settlements').select(SETTLEMENT_COLUMNS)
    .order('settlement_id').range(from,to));
   return rows.map(({realized,settled_at,...row})=>({
    ...row,seq:Number(row.seq),settled_at:iso(settled_at),realized_class:typeof realized?.value==='string'?realized.value:null,
   }));
  },
  digests(after,limit){
   return pages<DayDigest>((from,to)=>{
    const query=anon.from('judgment_ledger_digests').select(DIGEST_COLUMNS);
    if(after)query.gt('day',after);
    return query.order('day').range(from,to);
   },limit);
  },
  async digestWithLeaves(day){
   const {data,error}=await anon.from('judgment_ledger_digests').select(DIGEST_COLUMNS).eq('day',day).maybeSingle();
   if(error)throw error;
   if(!data)return null;
   const leaves=await pages<Leaf>((from,to)=>anon.from('judgment_ledger_leaves').select('kind,row_id,row_sha256')
    .eq('day',day).order('kind').order('row_id').range(from,to));
   return {digest:data as DayDigest,leaves};
  },
  async hiddenMethods(){
   const rows=await pages<HiddenMethod>((from,to)=>anon.rpc('track_record_hidden_methods')
    .order('methodology_id').order('version').range(from,to));
   return rows.map(r=>({...r,n_judgments:Number(r.n_judgments),hidden_since:r.hidden_since===null?null:iso(r.hidden_since)}));
  },
  async calibration(){
   const {data,error}=await anon.from('judgment_calibrations').select('state,n_independent,threshold_n,computed_at')
    .eq('methodology_id','macro_regime').eq('scope_type','all').order('computed_at',{ascending:false}).order('calibration_id').limit(1).maybeSingle();
   if(error)throw error;
   return data?{state:data.state,n_independent:Number(data.n_independent),threshold_n:Number(data.threshold_n),computed_at:iso(data.computed_at)}:null;
  },
 };
}
