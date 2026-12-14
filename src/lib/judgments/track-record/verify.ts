import {leafOf,leavesSha256,verifyChain} from './ledger';
import type {ChainProblem,DayDigest,Leaf,LedgerRow} from './types';

export interface VerifySource{
 digests():Promise<DayDigest[]>;
 leaves(day:string):Promise<Leaf[]>;
 publicRows(day:string):Promise<LedgerRow[]>;
 anchored?():Promise<DayDigest[]>;
}
export type VerifyProblem={
 day:string;row_id?:string;
 code:ChainProblem['code']|'leaves_sha256_mismatch'|'count_mismatch'|'row_hash_mismatch'|'row_missing_leaf'|'anchor_mismatch'|'anchor_missing';
};
export interface VerifyReport{
 ok:boolean;days:number;leaves:number;public_rows_checked:number;hidden_rows:number;problems:VerifyProblem[];
}

const key=({kind,row_id}:Leaf|LedgerRow)=>kind+':'+row_id;

function compareAnchors(days:DayDigest[],anchors:DayDigest[],problems:VerifyProblem[]){
 const remaining=new Map(days.map(d=>[d.day,d]));
 for(const anchor of anchors){
  const {day}=anchor,row=remaining.get(day);
  if(!row||Object.keys(row).some(k=>row[k as keyof DayDigest]!==anchor[k as keyof DayDigest])){
   problems.push({day,code:'anchor_mismatch'});
  }
  remaining.delete(day);
 }
 // The daily workflow may not have published the newest digest yet.
 for(const day of remaining.keys()){
  if(day!==days.at(-1)?.day)problems.push({day,code:'anchor_missing'});
 }
}

export async function verifyLedger(src:VerifySource,o:{from?:string;to?:string}):Promise<VerifyReport>{
 const days=await src.digests();
 const problems:VerifyProblem[]=verifyChain(days);
 const report:VerifyReport={ok:true,days:days.length,leaves:0,public_rows_checked:0,hidden_rows:0,problems};
 if(src.anchored)compareAnchors(days,await src.anchored(),problems);
 for(const {day,n_judgments,n_settlements,leaves_sha256} of days){
  if((o.from&&day<o.from)||(o.to&&day>o.to))continue;
  const leaves=await src.leaves(day);
  report.leaves+=leaves.length;
  if(leavesSha256(leaves)!==leaves_sha256)problems.push({day,code:'leaves_sha256_mismatch'});
  const judgments=leaves.filter(l=>l.kind==='j').length;
  if(judgments!==n_judgments||leaves.length-judgments!==n_settlements)problems.push({day,code:'count_mismatch'});
  const hidden=new Map(leaves.map(l=>[key(l),l]));
  for(const row of await src.publicRows(day)){
   report.public_rows_checked++;
   const leaf=hidden.get(key(row)),row_id=row.row_id;
   if(!leaf)problems.push({day,row_id,code:'row_missing_leaf'});
   else if(leaf.row_sha256!==leafOf(row).row_sha256)problems.push({day,row_id,code:'row_hash_mismatch'});
   hidden.delete(key(row));
  }
  report.hidden_rows+=hidden.size;
 }
 report.ok=problems.length===0;
 return report;
}
