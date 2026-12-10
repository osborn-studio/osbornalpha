import { useFormatter, useTranslations } from 'next-intl';
import type { LandingPayload } from '@/lib/public-landing/read';

type Coverage = LandingPayload['coverage'];

export function CoverageLine({ kind, coverage }: { kind: keyof Coverage; coverage: Coverage[keyof Coverage] }) {
  const t = useTranslations('landing.chain');
  const format = useFormatter();

  if (coverage.status === 'unavailable') {
    return <p className="mt-auto text-xs text-text-dim">{t('unavailable')}</p>;
  }

  return (
    <p className="mt-auto text-xs text-text-dim tabular-nums">
      {t(`${kind}.coverage`, { n: format.number(coverage.count), date: coverage.asOf })}
    </p>
  );
}
