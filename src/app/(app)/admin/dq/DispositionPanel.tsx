import {useEffect,useState} from 'react';
import {Panel} from '@/components/ui';
import {DATASETS} from '@/lib/dq/datasets';
import type {ReasonSummary} from '@/lib/dq/disposition/rules';
import type {selectors} from '@/lib/dq/disposition/selectors';
import {Rows,Detail,btn,s,type Row,type T} from './primitives';

type Scope=Pick<ReasonSummary,'dataset'|'reason_code'>;
type Rule=Scope&{rule_id:string;selector_id:keyof typeof selectors;selector_params:{candidate_index?:number};
 action:string;rationale:string;status:string;applied_count:number;preview_count:number;created_at:string;
 approved_at:string|null;approved_by:string|null;revoked_at:string|null;revoked_by:string|null};
export interface Dispositions{reasons:ReasonSummary[];rules:Rule[]}
interface Sample{id:string;natural_key:string;original_url?:string;payload:{key?:Row;candidate?:Row;candidates?:Row[];value?:unknown}}
interface Preview{rule_id:string;preview_count:number;issuers:number;samples:Sample[]}
const endpoint='/api/admin/dq/dispositions';
const field='min-h-9 rounded-md border border-border bg-bg-card px-2 text-text';
function selector({dataset,reason_code}:Scope):Rule['selector_id']{
 if(dataset===DATASETS.facts('US')&&reason_code==='odd_duration')return 'us_nonstandard_period';
 if(dataset===DATASETS.facts('US')&&reason_code==='identity_gp')return 'gp_prior_period_or_mixed_basis';
 if(dataset===DATASETS.facts('CN')&&reason_code==='ambiguous_value')return 'cn_update_flag_pair';
 if(dataset.startsWith('vendor.'))return 'vendor_key_later_succeeded';
 return 'all_open_for_reason';
}

export function DispositionPanel({t,data,time,reload,manual}:{t:T;data:Dispositions;time:(v:unknown)=>string;reload:()=>void;manual:Row[]}){
 const [desktop,setDesktop]=useState(false);
 useEffect(()=>{
  const media=window.matchMedia('(min-width: 768px)');
  const update=()=>setDesktop(media.matches);
  update();media.addEventListener('change',update);
  return ()=>media.removeEventListener('change',update);
 },[]);
 const [scope,setScope]=useState<(Scope&Pick<Rule,'selector_id'>)|null>(null);
 const [action,setAction]=useState('auto_close_on_pass');
 const [index,setIndex]=useState('');
 const [rationale,setRationale]=useState('');
 const [preview,setPreview]=useState<Preview|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const {reasons,rules}=data;
 const sum=(key:'open'|'over_14d')=>reasons.reduce((n,r)=>n+r[key],0);
 const heads=(keys:string[])=>keys.map(k=>t('dispositions.'+k));
 function open(row:Scope,draft?:Rule){
  setScope({dataset:row.dataset,reason_code:row.reason_code,selector_id:draft?.selector_id??selector(row)});
  setAction(draft?.action??'auto_close_on_pass');setIndex(String(draft?.selector_params.candidate_index??''));
  setRationale(draft?.rationale??'');setPreview(null);setError('');
  requestAnimationFrame(()=>document.getElementById('rule')?.scrollIntoView({block:'center'}));
 }
 async function submit(op:'preview'|'approve'|'revoke',id?:string){
  if(!desktop||busy||!window.matchMedia('(min-width: 768px)').matches)return;
  setBusy(true);setError('');
  if(op==='preview')setPreview(null);
  try{
   const body=scope&&op==='preview'?{...scope,action,rationale,
    selector_params:action==='adopt_candidate'?{candidate_index:Number(index)}:{}}:{op};
   const res=await fetch(id?endpoint+'/'+encodeURIComponent(id):endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
   const result=await res.json();
   if(!res.ok){
    if(op==='approve')setPreview(null);
    const key='conflicts.'+result.error;
    setError(t.has(key)?t(key):t('resolveFailed'));
    if(res.status===409)reload();
    return;
   }
   if(op==='preview')setPreview(result);
   else{
    setScope(null);setPreview(null);
    document.getElementById('log')?.scrollIntoView({block:'center'});
    if(result.materialize_failed?.length)setError(t('dispositions.materialize'));
   }
   reload();
  }catch{setPreview(null);setError(t('resolveFailed'));reload();}
  finally{setBusy(false);}
 }
 const adopt=scope?.reason_code==='ambiguous_value'&&(scope.dataset===DATASETS.facts('CN')||scope.dataset===DATASETS.facts('US'));
 const log=rules.map(r=>({key:r.rule_id,at:r.revoked_at??r.approved_at??r.created_at,lead:5,cells:[
  time(r.revoked_at??r.approved_at??r.created_at),
  <div key="rule">{r.dataset} · {r.reason_code}<div className="font-mono text-text-muted">{r.rule_id}</div>{r.rationale}</div>,
  t('dispositions.'+r.action)+(r.selector_params.candidate_index!=null?' #'+r.selector_params.candidate_index:''),
  r.applied_count??r.preview_count,<span key="actor">{s(r.approved_by)}{r.revoked_by?<small className="block">{t('dispositions.revoked')} · {r.revoked_by}</small>:null}</span>,t('dispositions.'+r.status),
  desktop&&r.status==='approved'?<button key="revoke" disabled={busy} className={btn+' text-warn'} onClick={()=>submit('revoke',r.rule_id)}>{t('dispositions.revoke')}</button>:
  desktop&&r.status==='draft'?<button key="draft" disabled={busy} className={btn} onClick={()=>open(r,r)}>{t('dispositions.repreview')}</button>:null,
 ]}));
 const individual=manual.map(r=>({key:String(r.id),at:String(r.resolved_at),lead:5,cells:[time(r.resolved_at),
  [r.dataset,r.reason_code,r.natural_key].join(' · '),t(r.status==='resolved_accept'?'accept':'reject'),1,s(r.resolved_by),t('dispositions.manual'),'—']}));
 return <Panel id="quarantine" title={t('dispositions.title')} className="space-y-3 text-xs">
  <p>{t('dispositions.summary',{n:sum('open'),old:sum('over_14d'),a:reasons.filter(r=>r.approved).length,b:reasons.length})}</p>
  <p className="text-text-dim">{t('dispositions.note')}</p>
  {!desktop?<p className="text-warn">{t('dispositions.desktop')}</p>:null}
  <h3>{t('dispositions.byReason')}</h3>
  <Rows id="reasons" head={heads(['reason','dataset','open','issuers','oldest','cause','rule',...(desktop?['edit']:[])])} empty={t('empty')}
   rows={reasons.map(r=>{
    const cause='dispositions.causes.'+r.reason_code;
    const active=rules.filter(x=>x.dataset===r.dataset&&x.reason_code===r.reason_code&&x.status==='approved');
    return {key:r.dataset+'/'+r.reason_code,lead:2,cells:[r.reason_code,r.dataset,r.open,r.issuers||'—',time(r.oldest_at),
     t.has(cause)?t(cause):'—',active.length?active.map(x=>t('dispositions.'+x.action)).join(' · '):t('dispositions.noRule'),
     ...(desktop?[<button key="open" className={btn} disabled={busy} onClick={()=>open(r)}>{t('evals.open')}</button>]:[])]};
   })}/>
  {error?<p role="alert" className="text-danger">{error}</p>:null}
  {desktop&&scope?<form id="rule" className="space-y-3 rounded-md border border-border p-3" onSubmit={e=>{e.preventDefault();submit('preview');}}>
   <h3>{t('dispositions.rule')} · {t('dispositions.draft')} · <span className="font-mono">{scope.reason_code} / {scope.dataset}</span></h3>
   <fieldset disabled={busy} className="space-y-2" onChange={()=>setPreview(null)}>
    <label className="flex items-center gap-2">{t('dispositions.action')}
     <select className={field} value={action} onChange={e=>setAction(e.target.value)}>
      {['auto_close_on_pass',...(adopt?['adopt_candidate']:[]),'accept','reject'].map(k=><option key={k} value={k}>{t('dispositions.'+k)}</option>)}
     </select>
    </label>
    {action==='adopt_candidate'?<label>{t('dispositions.index')} <input className={field} type="number" min={0} max={2147483647} required value={index} onChange={e=>setIndex(e.target.value)}/></label>:null}
    <p>{t('dispositions.selector')} · {t('dispositions.'+scope.selector_id)}</p>
    <label className="block">{t('dispositions.rationale')}<textarea required className={field+' mt-1 block w-full py-2'} value={rationale} onChange={e=>setRationale(e.target.value)}/></label>
    <button className={btn} disabled={!rationale.trim()||!!preview}>{t('dispositions.save')}</button>
   </fieldset>
   {preview?<>
    <p role="status">{t('dispositions.preview',{n:preview.preview_count,issuers:preview.issuers})} {action==='auto_close_on_pass'?t('dispositions.standing'):null}</p>
    <Rows head={heads(['sample','period','concept','value','source'])} empty={t('empty')} rows={preview.samples.map(({id,natural_key,original_url,payload})=>{
     const k=payload.key??{},candidate=payload.candidate??payload.candidates?.[Number(index)];
     return {key:id,cells:[s(k.issuer_id??natural_key),[k.period_start,k.period_end].filter(Boolean).join(' – ')||'—',s(k.concept??candidate?.concept),
      <div key="payload" className="max-w-60">{s(candidate?.value??payload.value)}<Detail value={payload}/></div>,
      original_url&&/^https?:\/\//i.test(original_url)?<a key="url" className="text-accent" href={original_url} target="_blank" rel="noreferrer">{t('evals.open')}</a>:'—']};
    })}/>
    <button type="button" disabled={busy} className={btn+' border-accent text-accent'} onClick={()=>submit('approve',preview.rule_id)}>{t('dispositions.approve')}</button>
    <button type="button" className={btn+' ml-2'} disabled={busy} onClick={()=>{setScope(null);setPreview(null);}}>{t('dispositions.keep')}</button>
   </>:null}
   <p className="text-text-muted">{t('dispositions.drift')}</p>
  </form>:null}
  <h3>{t('dispositions.log')}</h3>
  <Rows id="log" head={heads(['time','rule','action','count','actor','status','edit'])} empty={t('empty')}
   rows={[...log,...individual].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))}/>
  <p className="text-text-muted">{t('dispositions.undo')}</p>
 </Panel>;
}
