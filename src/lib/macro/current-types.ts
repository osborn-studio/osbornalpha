// The original types.ts is part of the immutable macro_regime@v2 closure.
import type * as Frozen from './types';
export * from './types';
export const OFFICIAL = ['federalreserve','treasury','bls','eia','nyfed'] as const;
export type Official = typeof OFFICIAL[number];
export type Adapter = Frozen.Adapter | Official;
export type SeriesSource = Omit<Frozen.SeriesSource,'adapter'> & {adapter:Adapter};
export type MacroSeriesDef = Omit<Frozen.MacroSeriesDef,'source'> & {source:SeriesSource|null};
export type EvidenceInput = Omit<Frozen.EvidenceInput,'adapter'> & {adapter:Adapter};
export type EvidenceObject = Omit<Frozen.EvidenceObject,'adapter'> & {adapter:Adapter};
