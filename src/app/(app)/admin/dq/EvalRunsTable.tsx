import {Panel} from '@/components/ui';
import type {EvalRunList} from '@/lib/evals/admin';
import type {GoldOverview} from './gold';
import {Rows,Pill,type T} from './primitives';

export function EvalRunsTable({t,gold,runs,time}:{t:T;gold:GoldOverview;runs:EvalRunList|null;time:(v:unknown)=>string}){
 const heads=(keys:string[])=>keys.map(k=>t('evals.'+k));
 return <Panel id="gold" title={t('evals.title')} className="space-y-3">
  <Rows empty={t('empty')} head={heads(['set','market','total','agreed','pending','mismatch','status'])}
   rows={[{key:gold.id,lead:6,cells:[gold.id,t('evals.us'),gold.total,gold.agreed,
    <a key="link" href="#checks" className="text-accent">{gold.pending} · {t('attention.links.checks')}</a>,gold.mismatches,
    gold.mismatches?t('evals.blocked'):t('evals.available')]},
    {key:'cn',lead:6,cells:[t('evals.cnSet'),t('evals.cn'),t('evals.planned'),'—','—','—',t('rulers.phase')]}]}/>
  <details id="checks" className="text-xs">
   <summary className="cursor-pointer text-accent">{t('evals.checks',{n:gold.sample.length})}</summary>
   <Rows head={heads(['case','printed','location','status','source'])} empty={t('empty')} rows={gold.sample.map(c=>({key:c.id,lead:3,
    cells:[c.id,c.value,t('evals.loc',{table:c.table,element:c.element,row:c.row}),t('evals.'+(c.result??'unchecked')),
     <a key="url" href={c.url} target="_blank" rel="noreferrer" className="text-accent">{t('evals.open')}</a>]}))}/>
  </details>
  <p className="text-xs text-text-dim">{t('evals.note')}</p>
  {runs?<Rows head={heads(['time','ruler','set','mode','pass','fail','missing','status','reportLink'])} empty={t('empty')}
   rows={runs.runs.map(r=>{
    const s=r.summary;
    return {key:r.run_id,lead:7,cells:[time(r.started_at),t('evals.'+r.kind),r.set_id,t('evals.'+r.mode),
     s?.correctness.pass??'—',s?.correctness.fail??'—',s?s.population-s.coverage.evaluated:'—',
     <Pill key="status" value={t('evals.'+r.status)} tone={r.status==='error'?'text-danger':['failed','incomplete'].includes(r.status)?'text-warn':'text-text'}/>,
     <a key="report" className="text-accent" target="_blank" rel="noreferrer" href={'/api/admin/evals/'+encodeURIComponent(r.run_id)}>{t('evals.open')}</a>]};
   })}/>:null}
  {['provenance','calibration'].map(id=><p key={id} id={id} className="text-xs text-text-dim">{t('rulers.'+id+'.name')} · {t('rulers.'+id+'.hint')}</p>)}
 </Panel>;
}
