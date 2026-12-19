import {useTranslations} from 'next-intl';
import {SourceDrawerShell} from '@/components/research-ui/source-drawer/SourceDrawer';
import type {Annotation} from '@/lib/copilot/citation/events';
import type {PackRow} from '@/lib/copilot/evidence-pack';
import type {OpenSource} from './CitedSources';

export function CalcPanel({item,claim,sources,onOpen,onClose}:{
  item:Annotation;claim:string;sources:PackRow[];onOpen:OpenSource;onClose:()=>void;
}){
  const t=useTranslations('market.copilot.citation');
  const reason=item.class==='live'?'liveCalc':item.check==='ok'?'matched':item.check==='mismatch'?'different':
    item.check==='unknown_handle'?'unknown_handle':item.check==='unresolved'?'unresolved':'bad_expr';
  return <SourceDrawerShell title={t('derived')} mobileTitle={t('derived')} mark="fact" kind="calculation"  onClose={onClose}>
    <div className="space-y-5 break-words p-4 text-sm">
      <h2 className="text-lg font-semibold">{t('derived')} · {claim}</h2>
      <section><h3>1 · {t('formula')}</h3>
        <code className="mt-2 block break-all rounded bg-bg-card p-3">{item.expr}</code></section>
      <section><h3>2 · {t('inputs')}</h3>
        {item.inputs?.map(h=>{
          const s=sources.find(r=>r.handle===h);
          return <div key={h} className="flex min-h-11 items-center justify-between gap-2 border-b border-border py-2">
            <div className="min-w-0"><span className="font-mono text-accent">{h}</span> {s?.label}
              <div className="font-mono">{s?.value_text} {s?.unit}</div></div>
            {s?.ref&&<button type="button" className="min-h-11 shrink-0 px-2 text-accent" onClick={()=>onOpen(s)}>{t('open')}</button>}
          </div>;
        })}
      </section>
      <section className="space-y-2"><h3>3 · {t('result')}</h3>
        <div>{t('recomputed')} · <b className="font-mono">{item.result??'—'}{item.unit}</b></div>
        <div>{t('written')} · <b className="font-mono">{claim}</b></div>
        <p className={item.check==='ok'?'text-text-dim':'text-rose-400'}>{t(reason)}</p>
      </section>
    </div>
  </SourceDrawerShell>;
}
