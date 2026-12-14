import type {Calibration,HiddenMethod} from './reads';
import {THRESHOLD_N_DECIDED} from './summary';
import type {DayDigest,TrGroup,TrUnitsResult} from './types';

export const SCOPE_NOTE_KEY='macro_regime_revision_stability';
const BRANCH_URL='https://github.com/osborn-studio/osbornalpha/blob/ledger-digests/digests.jsonl';
interface PayloadInput{
 units:TrUnitsResult;groups:TrGroup[];calibration:Calibration|null;hidden:HiddenMethod[];
 ledger:{first_day:string|null;latest:DayDigest|null};
 now:string;filter:{subject:string|null;year:string|null};
}
export type TrackRecordPayload=ReturnType<typeof buildPayload>;

export function buildPayload(input:PayloadInput){
 const {units,groups,calibration,hidden,ledger,now,filter:{subject,year}}=input;
 const matches=(key:string|null,y:string|null)=>(subject===null||key===subject)&&(year===null||y===year);
 const selected=units.units.filter(u=>matches(u.subject_key,u.reference_period.slice(0,4)))
  .sort((a,b)=>b.reference_period.localeCompare(a.reference_period)||a.subject_key.localeCompare(b.subject_key));
 return {
  generated_at:now,threshold_n_decided:THRESHOLD_N_DECIDED,scope_note:SCOPE_NOTE_KEY,
  summary:groups.filter(g=>matches(g.subject_key,g.year)),
  units:selected.map(u=>({...u,detail_href:u.scoring?`/api/judgments/${u.scoring.judgment.judgment_id}`:null})),
  calibration,hidden_methods:hidden.filter(m=>m.hidden_since!==null),
  ledger:{first_day:ledger.first_day,latest:ledger.latest?{day:ledger.latest.day,digest:ledger.latest.digest}:null,branch_url:BRANCH_URL},
  retrospective_excluded:units.retrospective_excluded,ungrouped_count:units.ungrouped.length,
 };
}
