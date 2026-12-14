import type {SourceDrawerPayload} from '@/lib/evidence/drawer';
export type {SourceDrawerPayload} from '@/lib/evidence/drawer';
import type {ResearchState} from '../states';

/** Evidence kinds of evidence-ref/1 (topic spec 2026-11-16 section 4.1). */
export const EVIDENCE_KINDS = ['macro_observation','industry_metric','financial_fact','document_citation','broker_report_meta','judgment'] as const;
export type EvidenceKind = typeof EVIDENCE_KINDS[number];
export const DRAWER_SECTIONS = ['identity','source','times','transform','licence','links'] as const;
export type DrawerSectionId = typeof DRAWER_SECTIONS[number];
export interface DrawerRow {key: string; label: string; value: string; mono?: boolean; href?: string; newTab?: boolean; state?: ResearchState}
export interface SourceDrawerExtras {
  title?: string;
  value?: string;
  period?: string;
  mark?: 'fact' | 'judgment';
  as_of?: string;
  relay?: string | null;
  evidence_href?: string;
  transform_label?: string;
  rows?: Partial<Record<DrawerSectionId, readonly DrawerRow[]>>;
  revisions?: readonly {period: string; value: string; available: string; version: string; current: boolean}[];
  links?: readonly {label: string; href: string; newTab?: boolean}[];
  states?: readonly ResearchState[];
}
export interface ValueAt {value: string; available_at: string}
/** Withheld and retracted inputs cannot carry a value. */
export type SourceDrawerInput =
  | {variant: 'ok'; payload: SourceDrawerPayload; extras?: SourceDrawerExtras}
  | {variant: 'revised'; payload: SourceDrawerPayload; extras?: SourceDrawerExtras; revised: {frozen: ValueAt; current: ValueAt}}
  | {variant: 'withheld'; kind: EvidenceKind; identity: {id: string; label: string}; reason: {code: string; text: string}}
  | {variant: 'retracted'; kind: EvidenceKind; identity: {id: string; label: string}; retraction: {category: string; at: string | null}};
export type DrawerText = (key: string) => string;
export type SourceDrawerAdapter<T> = (input: T) => SourceDrawerInput;
