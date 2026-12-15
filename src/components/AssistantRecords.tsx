'use client';

import {useEffect,useState} from 'react';
import {useLocale} from 'next-intl';

type Page = {runs:{id:string;created_at:string;question:string|null;ticker:string|null;method_id:string}[];count:number};
export function AssistantRecords() {
  const en = useLocale() === 'en';
  const t = (zh:string,english:string) => en ? english : zh;
  const [page,setPage] = useState<Page>();
  const [offset,setOffset] = useState(0);
  const [reload,setReload] = useState(0);
  const [error,setError] = useState(false);
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    const controller = new AbortController();
    fetch('/api/copilot/runs?offset='+offset,{signal:controller.signal,cache:'no-store'})
      .then(async response=>{
        if (!response.ok) throw new Error();
        const data:Page = await response.json();
        if (!controller.signal.aborted) {
          setPage(data);
          setError(false);
        }
      }).catch(()=>{if (!controller.signal.aborted) setError(true);});
    return ()=>controller.abort();
  },[offset,reload]);
  async function remove(id?:string) {
    const question = id ? t('删除这次运行及引用？','Delete this run and its citations?')
      : t('永久删除全部助理运行、回答和引用？','Permanently delete all assistant runs, answers and citations?');
    if (!confirm(question)) return;
    setBusy(true);
    try {
      const response = await fetch('/api/copilot/runs',{method:'DELETE',headers:{'content-type':'application/json'},
        body:JSON.stringify(id ? {id} : {all:true})});
      if (!response.ok) throw new Error();
      setPage(undefined);
      setOffset(0);
      setReload(n=>n+1);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-border bg-bg-card p-4 text-sm">
    <h2 className="text-base font-semibold">{t('助理记录','Assistant records')}</h2>
    <p>{t('问题、回答和引用保留 90 天，到期自动删除。已确认的决策记录单独保存。','Questions, answers and citations expire after 90 days. Confirmed decisions are stored separately.')}</p>
    {error && <button onClick={()=>setReload(n=>n+1)}>{t('操作失败，重试','Request failed. Retry')}</button>}
    {page && <>
      <div className="flex justify-between"><strong>{t('我的记录','My runs')} · {page.count}</strong>
        {page.count>0 && <button className="text-down" disabled={busy} onClick={()=>remove()}>{t('全部删除','Delete all')}</button>}</div>
      <ul className="divide-y divide-border">{page.runs.map(row=><li key={row.id} className="flex items-center gap-3 py-2">
        <div className="min-w-0 flex-1"><p className="truncate">{row.question || row.ticker || row.method_id}</p>
          <time className="text-xs text-text-dim">{new Date(row.created_at).toLocaleString()}</time></div>
        <button disabled={busy} onClick={()=>remove(row.id)}>{t('删除','Delete')}</button>
      </li>)}</ul>
      <div className="flex gap-4">
        {offset>0 && <button disabled={busy} onClick={()=>setOffset(offset-10)}>{t('上一页','Previous')}</button>}
        {offset+10<page.count && <button disabled={busy} onClick={()=>setOffset(offset+10)}>{t('下一页','Next')}</button>}
      </div>
    </>}
  </section>;
}
