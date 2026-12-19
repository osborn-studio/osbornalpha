import type {PackRow} from '../evidence-pack';
import type {CitationRow,ProvenanceSummary} from '../trace';

export interface Annotation {
  ordinal:number;
  start:number;
  end:number;
  class:CitationRow['class'];
  check:CitationRow['check_result'];
  handle?:string;
  expr?:string;
  inputs?:string[];
  result?:string;
  unit?:string;
  grade?:PackRow['grade'];
}
export interface Answer {text:string;citations:Annotation[]}
export interface Provenance {summary:ProvenanceSummary;sources:PackRow[]}
export interface AnnotatedOutput {answer:Answer;provenance:Provenance}
export type CitationEvent=({type:'answer'}&Answer)|({type:'provenance'}&Provenance)
  |{type:'notice';code:'provenance_unavailable'};

// Artifact params may also be supplied through the public write API. Fall back to plain text
// for older or malformed snapshots instead of rendering partial spans.
export function isAnnotatedOutput(value:unknown,text:string):value is AnnotatedOutput {
  const snapshot=value as AnnotatedOutput|undefined;
  const answer=snapshot?.answer, provenance=snapshot?.provenance;
  if(!answer||answer.text!==text||!Array.isArray(answer.citations)||!provenance?.summary||
     !Array.isArray(provenance.sources))return false;
  const counts=provenance.summary;
  if(counts.total!==answer.citations.length||![counts.sourced,counts.derived,counts.live,counts.unsourced,counts.mismatch]
    .every(n=>Number.isSafeInteger(n)&&n>=0))return false;
  const string=(v:unknown)=>typeof v==='string';
  const optional=(v:unknown)=>v==null||string(v);
  return answer.citations.every((c,i)=>c&&Number.isInteger(c.start)&&Number.isInteger(c.end)&&
    c.start>=(answer.citations[i-1]?.end??0)&&c.start<c.end&&c.end<=text.length&&
    c.ordinal===i&&[c.expr,c.handle,c.result,c.unit].every(optional)&&
    ['sourced','derived','live','unsourced','mismatch'].includes(c.class)&&
    (c.inputs===undefined||(Array.isArray(c.inputs)&&c.inputs.every(string))))&&
    provenance.sources.every(s=>s&&[s.label,s.handle,s.value_text,s.unit].every(string)&&
      [s.publisher,s.period].every(optional)&&
      (s.live?string(s.live.source)&&string(s.live.fetched_at)&&s.ref===null&&s.grade===null:
        s.ref&&string(s.ref.as_of)&&string(s.ref.id)&&['value','file'].includes(s.grade??'')));
}
