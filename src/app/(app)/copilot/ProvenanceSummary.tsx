import {useTranslations} from 'next-intl';
import type {ProvenanceSummary as Counts} from '@/lib/copilot/trace';

const bars={
  sourced:'bg-accent',derived:'bg-[color-mix(in_srgb,var(--accent)_40%,transparent)]',live:'border border-text-dim',
  unsourced:'border border-dashed border-text-muted',mismatch:'bg-[var(--danger)]',
};
const keys=Object.keys(bars) as (keyof typeof bars)[];
export function ProvenanceSummary({summary,failed=false}:{summary?:Counts;failed?:boolean}){
  const t=useTranslations('market.copilot.citation');
  return <div role="status" className="mb-4 space-y-3 rounded-md border border-border bg-bg-card p-3 text-sm">
    {!summary?t(failed?'failed':'pending'):!summary.total?t('empty'):<>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <strong>{t('count',{count:summary.total})}</strong>
        {keys.map(k=><span key={k} className="inline-flex items-center gap-1.5 text-xs text-text-dim">
          <i aria-hidden className={'h-2 w-3 rounded-sm '+bars[k]}/>{t(k)} <b className="font-mono text-text">{summary[k]}</b>
        </span>)}
      </div>
      <div aria-hidden className="flex h-2 gap-0.5">{keys.filter(k=>summary[k]).map(k=>
        <i key={k} className={'min-w-1 rounded-sm '+bars[k]} style={{flex:summary[k]}}/>)}</div>
    </>}
  </div>;
}
