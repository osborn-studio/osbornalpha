import {Panel} from '@/components/ui';
import type {DqDashboard} from '@/lib/dq/dashboard';
import {DAY,type RulerReading} from '@/lib/dq/rulers/types';
import {Rows,type T} from './primitives';

export function NeedsAttention({t,data,readings,pending}:{t:T;data:DqDashboard;readings:RulerReading[];pending:number}){
 const fresh=readings.find(r=>r.ruler==='freshness')?.detail;
 const q=readings.find(r=>r.ruler==='quarantine')?.detail;
 const now=Date.parse(data.refreshedAt);
 const age=(dates:string[])=>dates.length?Math.floor((now-Math.min(...dates.map(d=>Date.parse(d))))/DAY):null;
 const unlinked=Object.values(data.reconciliationsByPair).reduce((n,p)=>n+p.unlinked,0);
 const oldest=data.freshness.reduce((max,r)=>{
  if(!['stale','never_ok','error','review_due'].includes(r.status))return max;
  const since=data.unresolvedSince?.[r.dataset]??(r.status==='review_due'?r.policy.reviewBy:null);
  return Math.max(max,r.staleDays??0,since?age([since])??0:0);
 },0);
 const items=[
  {key:'late',n:Number(fresh?.unresolved_over_3d??0)+data.freshness.filter(r=>r.status==='review_due').length,
   days:oldest||null,target:'freshness'},
  {key:'old',n:Number(q?.over_14d),days:age((q?.reasons as {oldestAt:string}[]??[]).map(r=>r.oldestAt)),target:'reasons'},
  {key:'noRule',n:Number(q?.reasons_without_rule),target:'reasons'},
  {key:'unlinked',n:unlinked,days:age(data.unlinkedGroups?.map(g=>g.oldestAt)??[]),target:'pairs'},
  {key:'spot',n:pending,target:'checks'},
 ];
 const partial=!fresh||fresh.read_error||!q||q.read_error;
 return <Panel title={t('attention.title')}>
  {partial&&items.some(i=>i.n>0)?<p className="mb-2 text-xs text-danger">{t('rulers.readError')}</p>:null}
  <Rows head={['item','count','oldest','where','go'].map(k=>t('attention.'+k))} empty={partial?t('rulers.readError'):t('attention.none')}
   rows={items.filter(i=>i.n>0).map(({key,n,days,target})=>({key,cells:[t('attention.'+key),
    <strong key="count" className="font-mono text-warn">{n}</strong>,days==null?'—':t('days',{n:days}),t('attention.'+target),
    <a key="link" className="text-accent" href={'#'+target}>{t('attention.links.'+target)}</a>]}))}/>
 </Panel>;
}
