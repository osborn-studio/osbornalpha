import {useTranslations} from 'next-intl';
import type {PackRow} from '@/lib/copilot/evidence-pack';

export type OpenSource=(source:PackRow)=>void;
export function CitedSources({sources,onOpen}:{sources:PackRow[];onOpen:OpenSource}){
  const t=useTranslations('market.copilot.citation');
  if(!sources.length)return null;
  return <section className="mt-5 border-t border-border pt-3">
    <h3 className="mb-2 text-sm font-semibold">{t('sources')}</h3>
    {sources.map(s=>{
      const row=<>
        <span className="row-span-2 font-mono text-accent sm:row-span-1">{s.handle}</span>
        <span className="break-words">{s.label}</span>
        <span className="text-text-dim">{s.period}</span>
        <span className="col-start-2 break-words text-text-dim sm:col-start-auto">{s.live?.source??s.publisher} · {s.grade?t(s.grade):t('unarchived')}{s.live&&' · '+s.live.fetched_at}</span>
      </>;
      const style='grid w-full min-h-11 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-2 border-t border-border py-2 text-left text-xs sm:grid-cols-[3rem_minmax(0,1fr)_7rem_minmax(0,1fr)]';
      return s.ref?<button type="button" key={s.handle} className={style+' hover:bg-bg-card'} onClick={()=>onOpen(s)}>{row}</button>
        :<div key={s.handle} className={style}>{row}</div>;
    })}
  </section>;
}
