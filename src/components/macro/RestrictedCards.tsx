'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Unavailable } from '@/components/DataRights';
import type { DisplayAccess } from '@/lib/sources/display';
import { seriesById } from '@/lib/macro/series-registry';
import { KEY_INDICATORS } from './view-model';

export function RestrictedCards({ region, ids, access }: {
  region: 'US' | 'CN'; ids: string[]; access: Record<string, DisplayAccess>;
}) {
  const locale = useLocale() === 'en' ? 'en' : 'zh';
  const t = useTranslations('common.rights');
  const keys = KEY_INDICATORS[region];
  const ordered = new Set([...keys.filter(id => ids.includes(id)), ...ids]);
  return <section className="space-y-3">
    <p className="text-sm text-text-dim">{t('macro')}</p>
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {[...ordered].map(id => {
        const def = seriesById(id);
        if (!def || def.role === 'event_source') return null;
        return <article key={id} className="card-base min-w-0 space-y-2">
          <h3 className="text-sm font-semibold">{def.name[locale]}</h3>
          <p className="text-xs text-text-dim">{[def.source?.publisher[locale], t(def.nativeFrequency)].filter(Boolean).join(' · ')}</p>
          <Unavailable access={access[id]} />
        </article>;
      })}
    </div>
  </section>;
}
