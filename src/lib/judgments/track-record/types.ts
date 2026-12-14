// src/lib/judgments/track-record/types.ts
export type UnitStatus='pending'|'overdue'|'held'|'not_held'|'void'|'withdrawn'|'abstained';

export interface TrJudgment{
 judgment_id:string; subject_type:string; subject_key:string;
 methodology_id:string; methodology_version:string;
 as_of:string; registered_at:string; retrospective:boolean;
 abstained:boolean; abstain_reason:string|null;
 selected:string|null; reference_period:string|null;
 condition_text:{zh:string;en:string}|null;
 settle_after:string|null; settle_by:string|null;
}
export interface TrSettlement{
 settlement_id:string; judgment_id:string; seq:number;
 kind:'settled'|'void'|'withdrawn'|'reopened';
 outcome:'hit'|'miss'|null; realized_class:string|null;
 reason:string|null; actor:string|null; settled_at:string;
}
export interface TrRevision{judgment:TrJudgment;status:UnitStatus;timeline:TrSettlement[]}
export interface TrUnit{
 key:string; methodology_id:string; subject_type:string; subject_key:string; reference_period:string;
 status:UnitStatus; scoring:TrRevision|null; revisions:TrRevision[];
 changes:number; realized_class:string|null;
}
export interface TrUnitsResult{units:TrUnit[];retrospective_excluded:number;ungrouped:TrJudgment[]}

export interface TrCounts{
 held:number; not_held:number; void:number; withdrawn:number; pending:number; overdue:number; abstained:number;
 total:number; n_decided:number;
}
export interface TrRatio{held_share:number;wilson_low:number;wilson_high:number;baseline_share:number|null}
export interface TrGroup{
 scope:'all'|'subject'|'year'|'subject_year'; subject_key:string|null; year:string|null;
 counts:TrCounts; ratio:TrRatio|null;
}

export interface LedgerRow{kind:'j'|'s';row_id:string;day:string;payload:Record<string,unknown>}
export interface Leaf{kind:'j'|'s';row_id:string;row_sha256:string}
export interface DayDigest{
 day:string; seq:number; n_judgments:number; n_settlements:number;
 leaves_sha256:string; prev_digest:string; digest:string; algorithm_version:string;
}
export type ChainProblem={day:string;code:'gap'|'seq'|'prev_mismatch'|'digest_mismatch'};
