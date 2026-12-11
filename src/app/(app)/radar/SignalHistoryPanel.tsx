'use client';

import { useTranslations } from 'next-intl';
import { Panel, Tag } from '@/components/ui';
import { useSignals } from './useSignals';

export function SignalHistoryPanel({ ticker }: { ticker: string | null }) {
  const t = useTranslations('portfolio');
  const { events, stats, loading } = useSignals(ticker);

  return (
    <Panel title={ticker ? t('signalsRail.signalsTitleWithTicker', { ticker }) : t('signalsRail.signalsTitle')}>
      {loading && <p className="text-xs text-[var(--text-dim)]">{t('signalsRail.loading')}</p>}
      {!loading && !events.length && <p className="text-xs text-[var(--text-dim)]">{t('signalsRail.noRecentSignals')}</p>}
      <div className="space-y-1 text-xs">
        {events.slice(0, 6).map((e, i) => (
          <div key={i} className="flex items-center justify-between gap-2">
            <span className="num shrink-0 text-[var(--text-dim)]">{e.date.slice(5)}</span>
            <span className="truncate">{e.triggers.map((tr) => tr.desc).join(' · ')}</span>
            <Tag tone={e.bias === 'bull' ? 'up' : e.bias === 'bear' ? 'down' : 'neutral'}>
              {e.bias === 'bull' ? t('signalsRail.biasBull') : e.bias === 'bear' ? t('signalsRail.biasBear') : t('signalsRail.biasNeutral')}
            </Tag>
          </div>
        ))}
      </div>
      {stats && (
        <p className="mt-2 border-t border-[var(--border)] pt-1.5 text-[10px] text-[var(--text-dim)]">
          {t('signalsRail.hitRateSummary', {
            hitRate: (stats.hit_rate_5d * 100).toFixed(0),
            avgForward5d: stats.avg_forward_5d_pct.toFixed(1),
          })}
        </p>
      )}
    </Panel>
  );
}
