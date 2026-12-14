import { useTranslations } from 'next-intl';
import type { Calibration } from '@/lib/judgments/track-record/reads';
import type { TrGroup } from '@/lib/judgments/track-record/types';
import { StatusMark } from './StatusMark';
import { ratioView } from './view-model';

const order = ['held', 'not_held', 'void', 'withdrawn', 'pending', 'overdue', 'abstained'] as const;
const inset = 'space-y-1 rounded-md border border-border bg-bg-card p-4';

export function SummaryPanel({ group, years, calibration }: {
  group: TrGroup; years: string[]; calibration: Calibration | null;
}) {
  const t = useTranslations('trackRecord');
  const states = useTranslations('judgments.calibration');
  const ratio = ratioView(group);
  function filter(key: 'subject' | 'year', options: string[]) {
    const label = t(key === 'subject' ? 'f_region' : 'f_year');
    const selected = key === 'subject' ? group.subject_key : group.year;
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-text-dim">{label}</span>
        <div role="group" aria-label={label} className="flex flex-wrap rounded-md border border-border">
          {['', ...options].map(value => {
            const params = new URLSearchParams();
            const subject = key === 'subject' ? value : group.subject_key;
            const year = key === 'year' ? value : group.year;
            if (subject) params.set('subject', subject);
            if (year) params.set('year', year);
            const active = value === (selected ?? '');
            return (
              <a key={value} href={`?${params}#summary`} aria-current={active ? 'true' : undefined}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded px-3 ${active ? 'bg-[var(--accent-wash)] font-semibold' : 'text-text-dim hover:text-text'}`}>
                {!value ? t('all') : key === 'year' ? value : t(value.toLowerCase())}
              </a>
            );
          })}
        </div>
      </div>
    );
  }
  return (
    <section id="summary" className="space-y-4 rounded-md border border-border bg-bg-elevated p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">{t('sum_h')}</h2>
        <span className="mr-auto text-text-dim">{group.counts.total} {t('total')}</span>
        {filter('subject', ['CN', 'US'])}
        {filter('year', years)}
      </div>
      <dl className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-between sm:gap-5">
        {order.map(status => (
          <div key={status} className="flex min-h-8 items-center justify-between gap-1.5 sm:flex-col sm:items-start">
            <dt><StatusMark status={status} /></dt>
            <dd className="num text-lg sm:text-[22px]">{group.counts[status]}</dd>
          </div>
        ))}
      </dl>
      {ratio.kind === 'below_threshold' ? (
        <div className={inset}>
          <strong>{t('no_ratio', { threshold: ratio.threshold })}</strong>
          <p className="text-xs text-text-dim">{t('no_ratio_sub', { n: ratio.n_decided, threshold: ratio.threshold })}</p>
        </div>
      ) : (
        <dl className="grid gap-3 md:grid-cols-3">
          {[
            [t('ratio'), ratio.held_pct, `${ratio.held} / ${ratio.n_decided} ${t('decided')}`],
            [t('ci'), `${ratio.low_pct} – ${ratio.high_pct}`, 'Wilson'],
            [t('base'), ratio.baseline_pct ?? t('no_base'), t('base_sub')],
          ].map(([label, value, note]) => (
            <div key={label} className={inset}>
              <dt>{label}</dt><dd className="num text-2xl">{value}</dd><dd className="text-xs text-text-dim">{note}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-wrap items-baseline gap-2">
        <span>{t('cal')}</span>
        <span className="rounded border border-border px-2 py-1 text-xs">
          {!calibration ? t('no_cal') : calibration.state === 'insufficient' ? t('cal_v') : states(calibration.state)}
        </span>
        <p className="flex-auto basis-64 text-xs leading-relaxed text-text-dim">
          {calibration ? t('cal_sub', { n: calibration.n_independent, threshold: calibration.threshold_n }) : t('cal_note')}
        </p>
      </div>
    </section>
  );
}
