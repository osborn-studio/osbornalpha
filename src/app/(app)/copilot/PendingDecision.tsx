'use client';

import {useEffect,useState} from 'react';
import {useLocale,useTranslations} from 'next-intl';
import type {DecisionInput} from '@/lib/portfolio/validate';

export function PendingDecision({draft,runId,startedAt}:{
  draft:DecisionInput;runId:string|null;startedAt:number;
}) {
  const en = useLocale() === 'en';
  const t = (zh:string,english:string) => en ? english : zh;
  const action = useTranslations('portfolio.action');
  const [state,setState] = useState<'pending'|'saving'|'failed'|'saved'|'discarded'|'expired'>('pending');
  const [editing,setEditing] = useState(false);
  const [reason,setReason] = useState(draft.thesis ?? '');
  const [id,setId] = useState('');
  const [confirmation] = useState(()=>crypto.randomUUID());
  const expires = startedAt + 15*60_000;
  const active = state === 'pending' || state === 'failed';
  useEffect(()=>{
    if (!active) return;
    const timer = setTimeout(()=>setState('expired'),Math.max(0,expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[active,expires]);
  async function save() {
    if (!active || !runId) return;
    if (Date.now() >= expires) { setState('expired'); return; }
    setState('saving');
    try {
      const response = await fetch('/api/decisions',{
        method:'POST', headers:{'content-type':'application/json'},
        body:JSON.stringify({...draft,thesis:reason,source_type:'copilot',confirmed:true,
          source_ref:{...draft.source_ref,run_id:runId,confirmation}}),
      });
      if (response.status === 410) { setState('expired'); return; }
      if (!response.ok) throw new Error();
      setId((await response.json()).decision.id);
      setState('saved');
    } catch { setState('failed'); }
  }
  return <article className="mt-3 space-y-3 rounded-xl border border-border bg-bg-card p-4 text-sm">
    <h3 className="font-semibold">{t('决策记录','Decision')} · {draft.ticker} · {action(draft.action)}</h3>
    {editing && active ? <textarea className="w-full rounded border border-border bg-bg p-2" rows={3}
      aria-label={t('理由','Rationale')} value={reason} onChange={event=>setReason(event.target.value)}/> : <p className="break-words">{reason}</p>}
    <p>{t('目标价 / 止损','Target / Stop')}　{draft.target_price ?? '—'} / {draft.stop_loss ?? '—'}</p>
    <div role="status">
      {state === 'discarded' && t('已放弃，没有记录。','Discarded. Nothing saved.')}
      {state === 'expired' && t('已过时限，没有记录。','Expired. Nothing saved.')}
      {state === 'saving' && t('正在记录…','Saving…')}
      {state === 'saved' && <a className="text-accent" href={'/portfolio/decisions#decision-'+id}>{t('已记录 · 打开这条记录','Saved · Open decision')}</a>}
      {active && (!runId ? t('运行不可用，未记录。','Run unavailable. Nothing saved.') :
        state === 'failed' ? t('没有记录成功，请重试。','Could not save. Try again.') :
        t('待确认 · 运行开始 15 分钟后失效','Pending · Expires 15 minutes after the run starts'))}
    </div>
    {active && runId && <div className="flex flex-wrap items-center gap-4">
      <button className="rounded-lg bg-accent px-4 py-2 text-white" onClick={save}>{t('确认记录','Confirm decision')}</button>
      <button onClick={()=>setEditing(!editing)}>{editing ? t('完成修改','Done') : t('修改','Edit')}</button>
      <button onClick={()=>setState('discarded')}>{t('不记录','Discard')}</button>
    </div>}
  </article>;
}
