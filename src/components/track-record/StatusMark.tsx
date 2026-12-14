import { useTranslations } from 'next-intl';
import type { UnitStatus } from '@/lib/judgments/track-record/types';

const styles = {
  held: 'border-text bg-text text-bg',
  not_held: 'border-2 border-text px-2',
  void: 'border-dashed border-text-dim',
  withdrawn: 'border-dashed border-text-dim line-through',
  pending: 'border-border bg-bg-card',
  overdue: 'border-text',
  abstained: 'border-border',
} satisfies Record<UnitStatus, string>;

const glyphs = {
  held: <path d="M2 6.5l2.6 2.6L10 3.5" />,
  not_held: <path d="M3 3l6 6M9 3l-6 6" />,
  void: <path d="M2.5 6h7" />,
  withdrawn: <path d="M9 3.5H4.5a2.5 2.5 0 000 5H9M4 1.5l-2 2 2 2" />,
  pending: <g strokeWidth="1.6"><circle cx="6" cy="6" r="4.3" /><path d="M6 3.6V6l1.6 1" /></g>,
  overdue: <path strokeWidth="1.8" d="M6 2v5M6 9.3v.4" />,
  abstained: <circle strokeWidth="1.6" cx="6" cy="6" r="4.3" />,
};

export function StatusMark({ status }: { status: UnitStatus }) {
  const t = useTranslations('trackRecord.status');
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded text-xs font-medium ${status === 'not_held' ? '' : 'border px-[9px]'} ${styles[status]}`}>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2">{glyphs[status]}</svg>
      {t(status)}
    </span>
  );
}
