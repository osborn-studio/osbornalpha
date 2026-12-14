'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { InputsDrawer } from '@/components/judgments/InputsDrawer';
import type { JudgmentDetailResponse } from '@/components/judgments/api-types';
import { methodHref, minute } from '@/components/judgments/view-model';
import type { TrRevision, TrUnit } from '@/lib/judgments/track-record/types';
import { StatusMark } from './StatusMark';

const action = 'inline-flex min-h-11 items-center rounded border border-border px-3 hover:bg-bg-hover';

function Evidence({ revision }: { revision: TrRevision }) {
  const t = useTranslations('trackRecord');
  const { judgment_id, methodology_id, methodology_version } = revision.judgment;
  const [card, setCard] = useState<JudgmentDetailResponse['card'] | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  async function open() {
    setState('loading');
    try {
      const response = await fetch(`/api/judgments/${encodeURIComponent(judgment_id)}`);
      if (!response.ok) throw new Error('unavailable');
      const detail: JudgmentDetailResponse = await response.json();
      setCard(detail.card);
      setState('idle');
    } catch {
      setState('failed');
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={action} aria-busy={state === 'loading'} disabled={state === 'loading'} onClick={open}>{t('ev')}</button>
      <a className={action} href={methodHref(methodology_id, methodology_version)}>{t('method')} · {methodology_version}</a>
      {state === 'failed' && <span role="alert">{t('s_err_t')}</span>}
      {card && <InputsDrawer card={card} onClose={() => setCard(null)} />}
    </div>
  );
}

function Timeline({ revision }: { revision: TrRevision }) {
  const t = useTranslations('trackRecord');
  return (
    <ol className="space-y-2">
      <li><span className="num">{minute(revision.judgment.registered_at)} UTC</span> · <StatusMark status={revision.judgment.abstained ? 'abstained' : 'pending'} /></li>
      {revision.timeline.map(event => (
        <li key={event.settlement_id}>
          <span className="num">{minute(event.settled_at)} UTC</span> · {' '}
          {event.kind === 'reopened' ? t('reopened') : (
            <StatusMark status={event.kind === 'settled' ? (event.outcome === 'hit' ? 'held' : 'not_held') : event.kind} />
          )}
          {event.realized_class && ` · ${t(`q.${event.realized_class}`)}`}
          {event.reason && ` · ${event.reason}`}
        </li>
      ))}
    </ol>
  );
}

export function UnitDetail({ unit }: { unit: TrUnit }) {
  const t = useTranslations('trackRecord');
  const locale = useLocale() === 'en' ? 'en' : 'zh';
  const scoring = unit.scoring;
  const revisions = unit.revisions.filter(r => r.judgment.judgment_id !== scoring?.judgment.judgment_id);
  return (
    <div className="space-y-4 rounded-md border border-border bg-bg-card p-3 text-sm sm:p-4">
      {scoring && <div><h3 className="mb-1 font-medium">{t('cond')}</h3>{scoring.judgment.condition_text?.[locale] ?? '—'}</div>}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <h3 className="font-medium">{t('rev_h')}</h3>
          {!revisions.length && <p>{t('no_revisions')}</p>}
          {revisions.map(revision => {
            const j = revision.judgment;
            return (
              <div key={j.judgment_id} className="space-y-2 border-t border-border pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num">{minute(j.registered_at)} UTC</span>
                  {j.selected && t(`q.${j.selected}`)}
                  <StatusMark status={revision.status} />
                  {j.abstain_reason && (t.has(`reasons.${j.abstain_reason}`) ? t(`reasons.${j.abstain_reason}`) : j.abstain_reason)}
                </div>
                {revision.timeline.length > 0 && <Timeline revision={revision} />}
                <Evidence revision={revision} />
              </div>
            );
          })}
        </div>
        {scoring && (
          <div className="min-w-0 space-y-3">
            <h3 className="font-medium">{t('tl_h')}</h3>
            <Timeline revision={scoring} />
            <Evidence revision={scoring} />
          </div>
        )}
      </div>
    </div>
  );
}
