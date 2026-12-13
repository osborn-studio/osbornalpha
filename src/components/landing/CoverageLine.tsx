import { useFormatter, useTranslations } from 'next-intl';
import type { LandingPayload } from '@/lib/public-landing/read';

type Coverage = LandingPayload['coverage'];

export function CoverageLine({ kind, coverage }: { kind: keyof Coverage; coverage: Coverage[keyof Coverage] }) {
  const t = useTranslations('landing.chain');
  const format = useFormatter();

  if (coverage.status === 'unavailable') {
    return <p className="mt-auto text-xs text-text-dim">{t('unavailable')}</p>;
  }

  const date = new Date(coverage.asOf).toISOString().slice(0, 10);
  const copy = kind === 'industries' && 'sic' in coverage
    ? coverage.shenwan === null
      ? t('industries.sicOnly', { sic: format.number(coverage.sic), date })
      : t('industries.coverage', { sic: format.number(coverage.sic), shenwan: format.number(coverage.shenwan), date })
    : t(`${kind}.coverage`, { n: format.number(coverage.count), date });

  return (
    <p className="mt-auto text-xs text-text-dim tabular-nums">
      {copy}
    </p>
  );
}
