import type { TrackRecordPayload } from '@/lib/judgments/track-record/payload';
import { THRESHOLD_N_DECIDED } from '@/lib/judgments/track-record/summary';
import type { TrGroup } from '@/lib/judgments/track-record/types';

export interface DueRow { settle_after: string; settle_by: string; count: number; labels: string[] }

export function dueRows(units: TrackRecordPayload['units']): DueRow[] {
  const windows = new Map<string, DueRow>();
  for (const unit of units) {
    const j = unit.scoring?.judgment;
    if (unit.status !== 'pending' || !j?.settle_after || !j.settle_by) continue;
    const settle_after = j.settle_after.slice(0, 10);
    const settle_by = j.settle_by.slice(0, 10);
    const key = settle_after + '/' + settle_by;
    const row = windows.get(key) ?? { settle_after, settle_by, count: 0, labels: [] };
    row.count++;
    row.labels.push(`${unit.subject_key} ${unit.reference_period}`);
    windows.set(key, row);
  }
  return [...windows.values()].sort((a, b) => a.settle_after.localeCompare(b.settle_after) || a.settle_by.localeCompare(b.settle_by));
}

export function showDueCalendar({ counts }: TrGroup): boolean {
  return counts.n_decided === 0 && counts.pending > 0;
}

const pct = (share: number) => (share * 100).toFixed(1) + '%';

export function ratioView({ counts: { held, n_decided }, ratio }: TrGroup) {
  if (n_decided < THRESHOLD_N_DECIDED || !ratio) {
    return { kind: 'below_threshold' as const, n_decided, threshold: THRESHOLD_N_DECIDED };
  }
  return {
    kind: 'ratio' as const, held, n_decided,
    held_pct: pct(ratio.held_share), low_pct: pct(ratio.wilson_low), high_pct: pct(ratio.wilson_high),
    baseline_pct: ratio.baseline_share === null ? null : pct(ratio.baseline_share),
  };
}
