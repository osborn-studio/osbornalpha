import {useState} from 'react';
import {Panel} from '@/components/ui';
import {needsReview} from '@/lib/dq/dashboard-view';
import type {FreshRow} from '@/lib/dq/freshness';
import {Pill,Rows,btn,type T} from './primitives';

export function FreshnessTable({t,rows,time}:{t:T;rows:FreshRow[];time:(v:unknown)=>string}){
 const [filter,setFilter]=useState('all');
 const notStarted=rows.filter(r=>r.status==='not_started');
 const visible=rows.filter(r=>r.status!=='not_started'&&(filter==='all'||(filter==='disabled'?r.status==='disabled':needsReview(r))));
 return <Panel id="freshness" title={t('freshness.title')}>
  <div className="mb-2 flex flex-wrap gap-1 text-xs">
   {['all','issues','disabled'].map(key=><button key={key} type="button" aria-pressed={filter===key}
    onClick={()=>setFilter(key)} className={btn+' aria-pressed:border-accent aria-pressed:text-accent'}>{t('freshness.'+key)}</button>)}
  </div>
  <p className="mb-3 text-xs text-text-dim">{t('notes.freshness')}</p>
  {rows.filter(r=>r.notStartedContradicted).map(r=>
   <p key={r.dataset} role="alert" className="mb-2 break-all text-xs text-warn">{t('freshness.contradicted',{dataset:r.dataset})}</p>)}
  <Rows empty={t('empty')} head={['columns.dataset','columns.cadence','freshness.limit','columns.lastOk','freshness.checked','columns.status','freshness.note'].map(k=>t(k))}
   rows={visible.map(r=>{
    const {status,policy:p,lastErrorNote}=r;
    const tone=status==='error'?'text-danger':status==='fresh'?'text-text':needsReview(r)?'text-warn':'text-text-muted';
    const note=lastErrorNote?t('freshness.lastError',{message:lastErrorNote==='last_attempt_failed'?t('freshness.error',{n:r.consecutiveErrors}):lastErrorNote})
     :status==='disabled'?t('freshness.off'):r.unscheduled?t('freshness.manual'):r.singleHost?t('freshness.local'):p.kind==='event'?t('freshness.eventLimit'):'—';
    return {key:r.dataset,lead:5,cells:[r.dataset,t('freshness.'+(p.cadence??p.kind)),
     status==='disabled'?'—':p.reviewBy?t('freshness.review',{date:p.reviewBy}):p.maxAgeDays!=null?t('days',{n:p.maxAgeDays}):'—',
     time(r.lastOkAt),time(r.lastCheckedAt),
     <div key="flags" className="flex flex-wrap gap-1">
      <Pill value={t('freshness.'+status,{n:r.staleDays??r.consecutiveErrors})} tone={tone}/>
      {r.unscheduled?<Pill value={t('freshness.unscheduled')} tone="text-warn"/>:null}
      {r.singleHost?<Pill value={t('freshness.singleHost')}/>:null}
     </div>,note]};
   })}/>
  {filter==='all'&&notStarted.length>0?<section className="mt-4 text-xs">
   <h3 className="mb-2 font-medium">{t('freshness.not_started')}</h3>
   <dl className="grid gap-2">
    {notStarted.map(r=><div key={r.dataset}>
     <dt className="break-all font-mono">{r.dataset}</dt>
     <dd className="text-text-dim">{r.notStartedReason}</dd>
    </div>)}
   </dl>
  </section>:null}
 </Panel>;
}
