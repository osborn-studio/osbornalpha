import {addDaysIso} from '../time';
import {dayDigest,GENESIS_PREV,leafOf} from './ledger';
import type {DayDigest,Leaf,LedgerRow} from './types';

export const MAX_DAYS_PER_RUN=60;
export interface LedgerJobDeps{
 now():Date;
 lastDigest():Promise<DayDigest|null>;
 firstJudgmentDay():Promise<string|null>;
 rowsForDay(day:string):Promise<LedgerRow[]>;
 append(d:DayDigest,leaves:Leaf[],codeVersion:string):Promise<void>;
 codeVersion:string;
}
export interface LedgerReceipt{
 status:'success'|'preview'|'idle'|'disabled'|'error';
 days:Pick<DayDigest,'day'|'n_judgments'|'n_settlements'|'digest'>[];
 error:{code:string;day?:string}|null;
}

export function disabledReceipt():LedgerReceipt{return {status:'disabled',days:[],error:null};}

export async function runLedger(deps:LedgerJobDeps,o:{preview:boolean;enabled:boolean}):Promise<LedgerReceipt>{
 if(!o.enabled)return disabledReceipt();
 const days:LedgerReceipt['days']=[];
 let day:string|null=null;
 try{
  const today=deps.now().toISOString().slice(0,10);
  let last=await deps.lastDigest();
  day=last?addDaysIso(last.day,1):await deps.firstJudgmentDay();
  while(day&&day<today&&days.length<MAX_DAYS_PER_RUN){
   const leaves=(await deps.rowsForDay(day)).map(leafOf);
   const d=dayDigest(day,(last?.seq??0)+1,last?.digest??GENESIS_PREV,leaves);
   if(!o.preview)await deps.append(d,leaves,deps.codeVersion);
   days.push({day,n_judgments:d.n_judgments,n_settlements:d.n_settlements,digest:d.digest});
   last=d;
   day=addDaysIso(day,1);
  }
  return {status:!days.length?'idle':o.preview?'preview':'success',days,error:null};
 }catch(e){
  const code=e&&typeof e==='object'&&'code' in e&&typeof e.code==='string'?e.code:'ledger_failed';
  return {status:'error',days,error:day?{code,day}:{code}};
 }
}
