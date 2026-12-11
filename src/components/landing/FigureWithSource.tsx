import { useFormatter, useTranslations } from 'next-intl';
import type { LandingPayload } from '@/lib/public-landing/read';

export function FigureWithSource({ figure }: { figure: LandingPayload['figure'] }) {
  const t = useTranslations('landing.figure');
  const format = useFormatter();
  const card = 'min-w-0 rounded-md border border-border bg-bg-elevated p-5 sm:p-6';

  if (figure.status === 'unavailable') {
    return <figure className={card}><p className="text-sm text-text-dim">{t('unavailable')}</p></figure>;
  }

  const archiveMinute = new Date(figure.fetchedAt).toISOString().slice(0, 16).replace('T', ' ');
  const rows = [
    ['publisher', figure.publisher],
    ['series', <code key="series">{figure.seriesId}</code>],
    ['observation', <time key="observation" dateTime={figure.observationPeriod} className="tabular-nums">{figure.observationPeriod}</time>],
    ['archivedAt', <time key="archivedAt" dateTime={`${archiveMinute}+00:00`} className="tabular-nums">{archiveMinute} UTC</time>],
    ['archive', <code key="archive">{figure.contentHash.slice(0, 12)}</code>],
    ['original', <a key="original" href={figure.sourceUrl} className="break-all underline decoration-dotted underline-offset-4">{figure.sourceUrl}</a>],
  ] as const;

  return (
    <figure className={card}>
      <figcaption className="text-xs text-text-dim">{t('caption', { period: figure.observationPeriod })}</figcaption>
      <p id="landing-figure-label" className="mt-3 text-sm font-medium">{t('label', { period: figure.observationPeriod })}</p>
      <a
        href="#landing-figure-source"
        aria-describedby="landing-figure-label landing-figure-hint"
        className="mt-1 inline-block break-all rounded text-4xl font-medium tabular-nums underline decoration-dotted underline-offset-8 focus-visible:outline-accent"
      >
        {format.number(figure.value / 100, { style: 'percent', maximumFractionDigits: 12 })}
      </a>
      <p id="landing-figure-hint" className="mt-3 text-xs text-text-dim">{t('hint')}</p>
      <dl id="landing-figure-source" tabIndex={-1} className="mt-4 divide-y divide-border border-y border-border focus-visible:outline-accent">
        {rows.map(([key, value]) => (
          <div key={key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3 py-2 text-xs">
            <dt className="break-words text-text-dim">{t(`rows.${key}`)}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}
