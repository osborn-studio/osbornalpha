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
