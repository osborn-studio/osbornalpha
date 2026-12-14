import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { isPublicPageAuthed, PublicShell } from '@/components/landing/PublicShell';
import { DueCalendar } from '@/components/track-record/DueCalendar';
import { LedgerPanel } from '@/components/track-record/LedgerPanel';
import { SummaryPanel } from '@/components/track-record/SummaryPanel';
import { UnitTable } from '@/components/track-record/UnitTable';
import { dueRows, showDueCalendar } from '@/components/track-record/view-model';
import { trackRecordEnabled } from '@/lib/judgments/track-record/flag';
import { buildPayload } from '@/lib/judgments/track-record/payload';
import { trackRecordReads } from '@/lib/judgments/track-record/reads';
import { summarize } from '@/lib/judgments/track-record/summary';
import { buildUnits } from '@/lib/judgments/track-record/units';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  if (!trackRecordEnabled()) return {};
  const t = await getTranslations('trackRecord');
  return {
    title: t('name'), description: t('crumb'),
    alternates: { canonical: '/track-record', languages: { 'zh-CN': '/track-record', en: '/en/track-record' } },
  };
}

type Params = { subject?: string | string[]; year?: string | string[] };

async function readRecord(params: Params) {
  const reads = trackRecordReads();
  const now = new Date().toISOString();
  const [judgments, settlements, hidden, calibration, digests] = await Promise.all([
    reads.judgments(), reads.settlements(), reads.hiddenMethods(), reads.calibration(), reads.digests(null, Infinity),
  ]);
  const units = buildUnits(judgments, settlements, now);
  const groups = summarize(units.units);
  const subject = params.subject === 'CN' || params.subject === 'US' ? params.subject : null;
  const year = typeof params.year === 'string' && /^[1-9]\d{3}$/.test(params.year) ? params.year : null;
  const years = groups.flatMap(g => g.scope === 'year' && g.year ? [g.year] : []);
  if (year && !years.includes(year)) years.push(year);
  const record = buildPayload({
    units, groups, hidden, calibration, now, filter: { subject, year },
    ledger: { first_day: digests[0]?.day ?? null, latest: digests.at(-1) ?? null },
  });
  const group = record.summary.find(g => g.subject_key === subject && g.year === year)
    ?? { ...summarize([])[0], subject_key: subject, year };
  const query = new URLSearchParams();
  if (subject) query.set('subject', subject);
  if (year) query.set('year', year);
  return { record, group, years, query: query.size ? '?' + query : '' };
}

export default async function TrackRecordPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!trackRecordEnabled()) notFound();
  const [authed, locale, t, data] = await Promise.all([
    isPublicPageAuthed().catch(() => false), getLocale(), getTranslations('trackRecord'),
    searchParams.then(readRecord).catch(() => null),
  ]);
  return (
    <PublicShell authed={authed} locale={locale} path="/track-record" query={data?.query} disclaimer={t('foot')}>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-10 text-sm leading-relaxed [overflow-wrap:anywhere] sm:px-6">
        <div className="space-y-1.5">
          <h1 className="text-[32px] font-bold leading-tight tracking-tight">{t('name')}</h1>
          <p className="text-text-dim">{t('crumb')}</p>
        </div>
        {!data ? (
          <section role="alert" className="rounded-md border border-border bg-bg-elevated p-5">
            <h2 className="text-lg font-semibold">{t('s_err_t')}</h2>
            <p>{t('s_err_b')}</p>
          </section>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              <section className="rounded-md border border-border bg-bg-elevated p-4 sm:p-5">
                <h2 className="text-lg font-semibold">{t('what_h')}</h2>
                <ul className="mt-2 list-disc space-y-2 pl-5">
                  {['checked', 'excluded', 'rule'].map(key => (
                    <li key={key}>{t.rich(`what.${key}`, { strong: text => <strong>{text}</strong> })}</li>
                  ))}
                </ul>
              </section>
              <section className="rounded-md border border-[var(--border-active)] bg-[var(--accent-wash)] p-4 sm:p-5">
                <h2 className="font-semibold">{t('disc_h')}</h2>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[13px]">
                  <li>{t('disc.scope')}</li>
                  <li>{t('disc.coverage')}</li>
                  <li>{t('disc.sample')}</li>
                  <li>{t('disc.advice')}</li>
                </ol>
              </section>
            </div>
            <SummaryPanel group={data.group} years={data.years} calibration={data.record.calibration} />
            {showDueCalendar(data.group) && (
              <DueCalendar rows={dueRows(data.record.units)} overdue={data.group.counts.overdue > 0} />
            )}
            <UnitTable units={data.record.units} filtered={!!data.query} />
            <LedgerPanel record={data.record} />
          </>
        )}
      </main>
    </PublicShell>
  );
}
