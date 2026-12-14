import type { WithheldCounts } from './types';

export function countWithheld(cells: Iterable<{kind: string; reason?: string} | null>, sourceRestricted?: number) {
  const counts: WithheldCounts = { evidenceIncomplete: 0, citationPending: 0 };
  for (const cell of cells) {
    if (cell?.kind !== 'withheld') continue;
    if (cell.reason === 'evidence_incomplete') counts.evidenceIncomplete++;
    else counts.citationPending++;
  }
  if (sourceRestricted === undefined) return counts;
  return { ...counts, sourceRestricted, ...(sourceRestricted > 0 && { reason: 'source_restricted' as const }) };
}
