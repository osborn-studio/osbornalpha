import type {EvidenceRef} from '@/lib/evidence/ref';

export interface DerivedInput {handle:string;label:string;valueText:string;unit:string;ref?:EvidenceRef}
export type Prov =
  | {kind:'value';record:{kind:'calibration'|'frozen_input';id:string}}
  | {kind:'value'|'file';ref:EvidenceRef}
  | {kind:'derived';expr:string;inputs:DerivedInput[]}
  | {kind:'live';source:string;fetchedAt:string}
  | {kind:'none'};
