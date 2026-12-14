import type {SupabaseClient} from '@supabase/supabase-js';
import {getAdminSupabase} from '../../supabase/admin';
import {READ_PAGE} from '../db';
import type {LedgerJobDeps} from './ledger-job';
import type {DayDigest,LedgerRow} from './types';

const refusals=new Set(['ledger_day_not_closed','ledger_gap','ledger_seq','ledger_prev_mismatch','ledger_leaves_mismatch','unanchored_rows']);

export function ledgerDb(codeVersion:string):LedgerJobDeps{
 const admin:SupabaseClient=getAdminSupabase();
 return {
  codeVersion,now:()=>new Date(),
  async lastDigest(){
   const {data,error}=await admin.from('judgment_ledger_digests').select('*').order('day',{ascending:false}).limit(1).maybeSingle();
   if(error)throw error;
   return data as DayDigest|null;
  },
  async firstJudgmentDay(){
   const {data,error}=await admin.from('judgments').select('registered_at').order('registered_at').limit(1).maybeSingle();
   if(error)throw error;
   return data?new Date(data.registered_at).toISOString().slice(0,10):null;
  },
  async rowsForDay(day){
   const rows:LedgerRow[]=[];
   for(;;){
    const {data,error}=await admin.rpc('judgment_ledger_rows',{p_day:day}).order('kind').order('row_id').range(rows.length,rows.length+READ_PAGE-1);
    if(error)throw error;
    if(!data.length)return rows;
    rows.push(...data);
   }
  },
  async append(d,leaves,version){
   const {error}=await admin.rpc('append_ledger_digest',{
    p_day:d.day,p_seq:d.seq,p_n_judgments:d.n_judgments,p_n_settlements:d.n_settlements,
    p_leaves_sha256:d.leaves_sha256,p_prev_digest:d.prev_digest,p_digest:d.digest,
    p_algorithm_version:d.algorithm_version,p_code_version:version,p_leaves:leaves,
   });
   if(error){
    const code=refusals.has(error.message)?error.message:'ledger_append_failed';
    throw Object.assign(new Error(code),{code});
   }
  },
 };
}
