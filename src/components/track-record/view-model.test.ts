import { expect, it } from 'vitest';
import { summarize } from '@/lib/judgments/track-record/summary';
import { buildUnits } from '@/lib/judgments/track-record/units';
import type { TrJudgment } from '@/lib/judgments/track-record/types';
import { dueRows, ratioView, showDueCalendar } from './view-model';

const judgment = (subject_key: string, month: string, due: string): TrJudgment => ({
  judgment_id: subject_key + month, subject_type: 'macro_region', subject_key,
  methodology_id: 'macro_regime', methodology_version: 'v2', as_of: month + '-01',
  registered_at: month + '-01T00:00:00Z', retrospective: false, abstained: false,
  abstain_reason: null, selected: 'recovery', reference_period: month, condition_text: null,
  settle_after: due + '-01T00:00:00Z', settle_by: due + '-31T00:00:00Z',
});
const { units } = buildUnits([
  judgment('US', '2026-11', '2027-03'), judgment('CN', '2026-11', '2027-03'),
  judgment('CN', '2026-09', '2027-01'), judgment('US', '2026-06', '2026-10'),
], [], '2026-12-01');
const held = { ...units[0], status: 'held' as const, realized_class: 'recovery' };

it('groups pending entries by due window in ascending order', () => {
  expect(dueRows(units.map(unit => ({ ...unit, detail_href: null })))).toEqual([
    { settle_after: '2027-01-01', settle_by: '2027-01-31', count: 1, labels: ['CN 2026-09'] },
    { settle_after: '2027-03-01', settle_by: '2027-03-31', count: 2, labels: ['CN 2026-11', 'US 2026-11'] },
  ]);
});

it('shows the calendar only with pending entries and no decisions', () => {
  expect(showDueCalendar(summarize(units)[0])).toBe(true);
  expect(showDueCalendar(summarize([])[0])).toBe(false);
  expect(showDueCalendar(summarize([...units, held])[0])).toBe(false);
});

it('withholds ratios through 19 decisions and formats percentages at 20', () => {
  const rows = Array.from({ length: 19 }, () => held);
  expect(ratioView(summarize(rows)[0])).toEqual({ kind: 'below_threshold', n_decided: 19, threshold: 20 });
  const group = summarize([...rows, { ...held, status: 'not_held', realized_class: 'overheat' }])[0];
  expect(ratioView(group)).toEqual({
    kind: 'ratio', held_pct: '95.0%', low_pct: '76.4%', high_pct: '99.1%',
    baseline_pct: '95.0%', n_decided: 20, held: 19,
  });
  expect(ratioView(summarize([...rows, { ...held, realized_class: null }])[0])).toMatchObject({ baseline_pct: null });
});
