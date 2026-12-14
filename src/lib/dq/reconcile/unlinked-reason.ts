export const UNLINKED_REASONS=['filing_absent','accession_mismatch','period_mismatch'] as const;
export type UnlinkedReason=typeof UNLINKED_REASONS[number];
