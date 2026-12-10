'use client';

import { useTranslations } from 'next-intl';
import { Panel, Tag } from '@/components/ui';
import type { Decision } from '@/lib/supabase/database.types';

export function DecisionsRail({ openDecisions, onFocus }: {
  openDecisions: Decision[];
  onFocus: (t: string) => void;
}) {
  const t = useTranslations('portfolio');

  return (
    <div className="space-y-3">
      <Panel title={t('signalsRail.openDecisionsTitle', { count: openDecisions.length })}>
        <div className="space-y-1 text-xs">
          {openDecisions.slice(0, 8).map((d) => (
            <button key={d.id} onClick={() => onFocus(d.ticker)}
              className="flex w-full items-center justify-between rounded px-1 py-0.5 text-left hover:bg-[var(--bg-card)]">
              <span className="num">{d.ticker}</span>
              <Tag tone={d.action === 'buy' || d.action === 'add' ? 'up' : d.action === 'sell' || d.action === 'trim' ? 'down' : 'neutral'}>
                {d.action}
              </Tag>
            </button>
          ))}
          {!openDecisions.length && <p className="text-[var(--text-dim)]">{t('signalsRail.noOpenDecisions')}</p>}
        </div>
      </Panel>

      <p className="text-center text-[10px] text-[var(--text-dim)]">{t('signalsRail.copilotHint')}</p>
    </div>
  );
}
