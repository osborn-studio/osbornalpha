import {trendSegments} from '@/lib/dq/dashboard-view';
import {DAY,type RulerReading,type RulerId} from '@/lib/dq/rulers/types';
import type {TrendPoint} from '@/lib/dq/rulers/snapshot';
import {Pill,btn,type T} from './primitives';

export interface RulerData{readings:RulerReading[];trend:Partial<Record<RulerId,TrendPoint[]>>;snapshotAt:string|null}
type Props=Omit<RulerData,'snapshotAt'>&{t:T;now:number;time:(value:unknown)=>string;retry:()=>void};
const targets={gold:'gold',dual_source:'pairs',provenance:'provenance',calibration:'calibration',freshness:'freshness'};

function Trend({t,points}:{t:T;points:TrendPoint[]}){
 const segments=trendSegments(points);
 if(segments.flat().length<2)return <span className="sm:h-7">{t('rulers.noTrend')}</span>;
 return <svg viewBox="0 0 160 28" className="h-7 w-full" role="img" aria-label={t('rulers.trend')}>
  <line x1="0" y1="4" x2="160" y2="4" stroke="var(--accent)" strokeDasharray="3 3"/>
  {segments.map(line=>line.length>1
   ?<polyline key={line[0]} points={line.join(' ')} fill="none" stroke="currentColor" strokeWidth="1.5"/>
   :<circle key={line[0]} cx={line[0].split(',')[0]} cy={line[0].split(',')[1]} r="2" fill="currentColor"/>)}
 </svg>;
}

export function RulerTiles({t,readings,trend,now,time,retry}:Props){
 return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
  {readings.map(({ruler:id,status,value,numerator,denominator,measuredAt,detail})=>{
   if(id==='quarantine')return null;
   const card='flex min-w-0 flex-col gap-1.5 rounded-md border border-border bg-bg-elevated p-3 text-xs text-text-dim';
   const name=<span className="font-medium text-text lg:min-h-8">{t(`rulers.${id}.name`)}</span>;
   if(detail.read_error)return <div key={id} data-ruler={id} className={card}>{name}
    <span role="alert" className="text-danger">{t('rulers.readError')}</span>
    <button type="button" className={btn} onClick={retry}>{t('rulers.retry')}</button></div>;
   const empty=status==='unmeasured'||value===null,stale=status==='stale';
   const phase=id==='provenance'||id==='calibration';
   const label=stale&&measuredAt?t('rulers.ago',{n:Math.floor((now-Date.parse(measuredAt))/DAY)}):t(`rulers.${empty?'phase':status}`);
   const counts=detail.counts as Record<string,number>|undefined;
   return <a key={id} data-ruler={id} href={'#'+targets[id]} className={card+' hover:border-accent'}>
    {name}
    <span className="flex flex-wrap items-center gap-2">
     <strong className={`font-mono text-xl tabular-nums sm:text-2xl ${empty||stale?'text-text-muted':'text-text'}`}>
      {id==='freshness'&&numerator!=null&&denominator!=null?`${numerator} / ${denominator}`:empty?t('rulers.unmeasured'):`${Number((value*100).toFixed(2))}%`}
     </strong>
     {!empty||phase?<Pill value={label} tone={status==='fail'?'text-warn':status==='pass'?'text-text':'text-text-muted'}/>:null}
    </span>
    {id==='freshness'?<span>{t('rulers.freshness.notStarted',{n:Number(detail.not_started??0)})}</span>:null}
    {id==='dual_source'&&typeof detail.covered_issuers==='number'?<span>
     {typeof detail.us_universe==='number'
      ?t('rulers.dual_source.coverageOf',{n:detail.covered_issuers,total:detail.us_universe})
      :t('rulers.dual_source.coverage',{n:detail.covered_issuers})}
    </span>:null}
    <span>{t('rulers.line')} {t(`rulers.${id}.${empty?'goal':'line'}`)}</span>
    {phase||empty?<span>{t(`rulers.${id}.hint`)}</span>:
     <span>{t(`rulers.${id}.detail`,{a:numerator??'—',b:denominator??'—',unlinked:Number(detail.unlinked??0),missing:Number(detail.not_compared??0),stale:counts?.stale??'—',error:counts?.error??'—',never_ok:counts?.never_ok??'—',review_due:counts?.review_due??'—'})}</span>}
    <span className="mt-auto hidden sm:block"><Trend t={t} points={empty?[]:trend[id]??[]}/></span>
    {measuredAt&&!empty?<span>{t('rulers.last',{time:time(measuredAt)})}</span>:null}
   </a>;
  })}
 </div>;
}
