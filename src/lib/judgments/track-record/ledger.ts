// src/lib/judgments/track-record/ledger.ts
import {digest,sha256} from '../canonical';
import {addDaysIso} from '../time';
import type {ChainProblem,DayDigest,Leaf,LedgerRow} from './types';

export const LEDGER_ALGORITHM='ledger-digest/1';
export const GENESIS_PREV='0'.repeat(64);
export const JUDGMENT_LEAF_FIELDS=[
 'judgment_id','subject_type','subject_key','judgment_type','methodology_id','methodology_version',
 'kind','as_of','registered_at','retrospective','inputs_hash','abstained','abstain_reason','claim',
 'condition','horizon','target','label_policy','settle_after','settle_by',
] as const;
export const SETTLEMENT_LEAF_FIELDS=[
 'settlement_id','judgment_id','seq','kind','outcome','realized','evidence','resolver','resolver_version','reason','settled_at',
] as const;

export function leafOf({kind,row_id,payload}:LedgerRow):Leaf{
 const fields=kind==='j'?JUDGMENT_LEAF_FIELDS:SETTLEMENT_LEAF_FIELDS;
 const selected:Record<string,unknown>={};
 for(const field of fields){
  if(!Object.hasOwn(payload,field))throw new Error(`缺少存证字段 / Missing ledger field: ${field}`);
  selected[field]=payload[field];
 }
 return {kind,row_id,row_sha256:digest(selected)};
}

const cmp=(a:string,b:string)=>a<b?-1:a>b?1:0;
export function leavesSha256(leaves:Leaf[]):string{
 const ordered=[...leaves].sort((a,b)=>cmp(a.kind,b.kind)||cmp(a.row_id,b.row_id));
 return sha256(ordered.map(l=>`${l.kind}:${l.row_id}:${l.row_sha256}`).join('\n'));
}

const hashDay=(version:string,day:string,prev:string,hash:string)=>sha256([version,day,prev,hash].join('\n'));

export function dayDigest(day:string,seq:number,prev:string,leaves:Leaf[]):DayDigest{
 const n_judgments=leaves.filter(l=>l.kind==='j').length;
 const leaves_sha256=leavesSha256(leaves);
 return {
  day,seq,n_judgments,n_settlements:leaves.length-n_judgments,leaves_sha256,prev_digest:prev,
  digest:hashDay(LEDGER_ALGORITHM,day,prev,leaves_sha256),algorithm_version:LEDGER_ALGORITHM,
 };
}

export function verifyChain(digests:DayDigest[]):ChainProblem[]{
 const problems:ChainProblem[]=[];
 let previous:DayDigest|undefined;
 for(const row of digests){
  const {day,seq,prev_digest,algorithm_version,leaves_sha256}=row;
  if(previous&&day!==addDaysIso(previous.day,1))problems.push({day,code:'gap'});
  if(seq!==(previous?.seq??0)+1)problems.push({day,code:'seq'});
  if(prev_digest!==(previous?.digest??GENESIS_PREV))problems.push({day,code:'prev_mismatch'});
  if(row.digest!==hashDay(algorithm_version,day,prev_digest,leaves_sha256))problems.push({day,code:'digest_mismatch'});
  previous=row;
 }
 return problems;
}
