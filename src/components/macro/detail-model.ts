// src/components/macro/detail-model.ts
// Indicator detail helpers (spec §3.3). Period changes and yoy come from the server (transform=diff|yoy, exact decimals);
// numbers become floats only as chart coordinates. Long histories load as bounded date chunks. Event markers: derived policy events (arrows) and FOMC calendar entries (circles).
import type {AssetByCycle} from '@/lib/macro/series-extras';
import type {Cycle} from '@/lib/macro/cycles';
import {MACRO_CATALOG} from '@/lib/macro/current-catalog';
import {US_TARGET_UPPER_ID, type PolicyEvent} from '@/lib/macro/events';
import type {CalendarEvent} from '@/lib/macro/fomc';
import type {MacroSeriesDef,PeriodKind} from '@/lib/macro/current-types';
import type {ChartBand,ChartMarker,MarkerLayers,LinePoint} from './charts/MacroLineChart';
import {MISSING,roundDecimalText} from './macro-format';
import type {SeriesJson,SeriesObsJson,SourceJson} from './view-model';
export type DetailWindow='y1'|'y3'|'y5'|'y10'|'all';
const YEARS:Record<Exclude<DetailWindow,'all'>,number>={y1:1,y3:3,y5:5,y10:10};
/** Windows offered per series: daily series stop at 5Y (their history is long and dense), the rest start at 3Y. */
export const windowsFor=(period:PeriodKind):DetailWindow[]=>period==='day'?['y1','y3','y5']:['y3','y5','y10','all'];
export const defaultWindow=(period:PeriodKind):DetailWindow=>period==='day'?'y1':'y5';
/** Start of the history requested for `all` (before any catalog series begins). */
export const ALL_START='1940-01-01';
export function windowFrom(w:DetailWindow,today:string):string{
 if(w==='all')return ALL_START;
 const d=`${Number(today.slice(0,4))-YEARS[w]}${today.slice(4,10)}`;
 return d.endsWith('-02-29')?`${d.slice(0,8)}28`:d;
}
const DAY_MS=86_400_000;
const shiftDays=(d:string,n:number)=>new Date(Date.parse(`${d}T00:00:00Z`)+n*DAY_MS).toISOString().slice(0,10);
/** Chunk spans that keep every request under the API's 600-point limit: daily 500 days, monthly 40 years, quarterly 100 years. */
const SPAN:Record<PeriodKind,{days?:number;years?:number}>={day:{days:500},month:{years:40},quarter:{years:100}};
export function dateChunks(from:string,to:string,period:PeriodKind):{from:string;to:string}[]{
 const out:{from:string;to:string}[]=[];const span=SPAN[period];
 let start=from;
 while(start<=to){
  const next=span.days?shiftDays(start,span.days):`${Number(start.slice(0,4))+(span.years??1)}${start.slice(4,10)}`;
  const end=next>to?to:shiftDays(next,-1);
  out.push({from:start,to:end});
  if(next>to)break;
  start=next;
 }
 return out;
}
export type Transform='raw'|'yoy'|'diff';
/** Fetches bounded date chunks in parallel and merges them (oldest first); extras (cycles, events, def) come from the last chunk. */
export async function fetchSeriesWindow(seriesId:string,from:string,to:string,period:PeriodKind,transform:Transform,fetcher:typeof fetch=fetch,asOf?:string):Promise<SeriesJson>{
 const chunks=dateChunks(from,to,period);
 const parts=await Promise.all(chunks.map(async c=>{
  const q=new URLSearchParams({from:c.from,to:c.to});if(transform!=='raw')q.set('transform',transform);if(asOf)q.set('asOf',asOf);
  const r=await fetcher(`/api/macro/series/${encodeURIComponent(seriesId)}?${q}`);
  const b=await r.json().catch(()=>null);
  if(!r.ok)throw new Error(b?.error?.code??`http_${r.status}`);
  return b as SeriesJson;
 }));
 const last=parts[parts.length-1];
 const seen=new Set<string>();
 const observations=parts.flatMap(p=>p.observations).filter(o=>{const k=`${o.period_end}|${o.observation_id??o.computed?.inputs[1]}`;if(seen.has(k))return false;seen.add(k);return true;})
  .sort((x,y)=>x.period_end<y.period_end?-1:x.period_end>y.period_end?1:0);
 return {...last,observations};
}
/** Declared yoy derivation of a series: the yoy series that derives from it, or itself when it is the yoy. */
export function yoyOf(def:Pick<MacroSeriesDef,'id'|'derive'>,catalog:readonly Pick<MacroSeriesDef,'id'|'derive'>[]=MACRO_CATALOG):{self:boolean;id:string}|null{
 const isYoy=(d:Pick<MacroSeriesDef,'derive'>)=>d.derive?.kind==='yoy_from_index'||d.derive?.kind==='index_minus_100';
 if(isYoy(def))return {self:true,id:def.id};
 const child=catalog.find(d=>isYoy(d)&&d.derive?.from===def.id);
 return child?{self:false,id:child.id}:null;
}
/** Chart coordinates (floats only here). In diff mode the observations are the server's computed diff rows. */
export function chartPoints(obs:readonly Pick<SeriesObsJson,'period_end'|'value_text'>[],period?:PeriodKind):LinePoint[] {
 const points:LinePoint[]=[];
 for(const o of obs){
  if(period==='month' && points.length){
   const previous=points.at(-1)!.time;
   let next=new Date(Date.UTC(Number(previous.slice(0,4)),Number(previous.slice(5,7))+1,0));
   while(next.toISOString().slice(0,10)<o.period_end){
    points.push({time:next.toISOString().slice(0,10),value:null});
    next=new Date(Date.UTC(next.getUTCFullYear(),next.getUTCMonth()+2,0));
   }
  }
  const value=typeof o.value_text==='string'&&o.value_text.trim()!==''?Number(o.value_text):NaN;
  points.push({time:o.period_end,value:Number.isFinite(value)?value:null});
 }
 return points;
}
/** Computed diff text by period (server rows with computed.kind = diff). */
export const diffByPeriod=(rows:readonly SeriesObsJson[]):Map<string,string>=>new Map(rows.filter(r=>r.computed?.kind==='diff').map(r=>[r.period_end,r.value_text]));
/** Transform id/version shown in the table header: the computed diff version, else the stored transform of the first row. */
export const transformLabel=(rows:readonly SeriesObsJson[],diff:boolean):string|null=>{
 const r=rows[0];if(!r)return null;
 return diff?r.computed?.version??null:r.transform??null;
};
export const bandsOf=(cycles:readonly Cycle[]):ChartBand[]=>cycles.map(c=>({start:c.start,end:c.end,direction:c.direction}));
/** The current US DTO has no series_id; its target-range identity always uses the upper target series. */
export type MarkerEvent=Pick<PolicyEvent,'effective_date'|'change_bp'> & {kind?:string;region?:string;series_id?:string};
export const eventIdentity=(e:MarkerEvent):string=>`${e.kind??'policy_target_change'}|${e.region??'US'}|${e.series_id??US_TARGET_UPPER_ID}|${e.effective_date}`;
type CalendarMark=Pick<CalendarEvent,'start'|'end'>;
function eventRows<E extends MarkerEvent>(events:readonly E[],calendar:readonly CalendarMark[],layers:MarkerLayers){
 const seen=new Set<string>();
 const rows=[...(layers.derived!==false?events.map(event=>({key:eventIdentity(event),date:event.effective_date,kind:'derived' as const,event})):[]),
  ...(layers.calendar?calendar.map(event=>({key:`${event.start}|${event.end}`,date:event.end,kind:'calendar' as const,event})):[])];
 return rows.filter(r=>{const key=`${r.kind}|${r.key}`;if(seen.has(key))return false;seen.add(key);return true;});
}
/** Latest six enabled events, with deterministic same-day order. Calendar effective date is the meeting end. */
export function recentEvents<E extends MarkerEvent>(events:readonly E[],calendar:readonly CalendarMark[],layers:MarkerLayers={}){
 return eventRows(events,calendar,layers).sort((a,b)=>b.date.localeCompare(a.date)||(a.kind===b.kind?0:a.kind==='derived'?-1:1)||a.key.localeCompare(b.key)).slice(0,6);
}
/** Keep distinct identities even when their chart coordinates coincide. */
export function markersOf(events:readonly MarkerEvent[],calendar:readonly CalendarMark[],firstPeriod:string,layers:MarkerLayers={}):ChartMarker[]{
 return eventRows(events,calendar,layers).filter(r=>r.date.slice(0,7)>=firstPeriod.slice(0,7)).map(r=>({time:r.date,kind:r.kind,
  text:r.kind==='derived'&&Math.abs(Number(r.event.change_bp))>=25?`${r.event.change_bp} bp`:''}))
  .sort((a,b)=>a.time.localeCompare(b.time)||a.kind.localeCompare(b.kind));
}
export const cycleKey=(c:Pick<Cycle,'basis'|'direction'>):string=>c.basis==='policy_events'?`detail.policyDirection.${c.direction}`:`detail.direction.${c.direction}`;
export function assetChangeView(a:Pick<AssetByCycle,'change_text'|'change_kind'>):{text:string;tone:'up'|'down'|'flat'|'missing'}{
 if(a.change_text===null)return {text:MISSING,tone:'missing'};
 const r=roundDecimalText(a.change_text,a.change_kind==='bp'?0:2);
 const neg=r.startsWith('-');const abs=neg?r.slice(1):r;const zero=/^0(\.0+)?$/.test(abs);
 const text=`${zero?'':neg?'−':'+'}${abs}${a.change_kind==='pct'?'%':` ${a.change_kind}`}`;
 return {text,tone:zero?'flat':neg?'down':'up'};
}
export function sourceJsonOf(def:Pick<MacroSeriesDef,'source'>):SourceJson|null{
 const s=def.source;
 return s?{publisher:s.publisher,via:s.via??null,fetch_host:s.fetchHost,adapter:s.adapter,rights:s.rights,attribution:s.attribution}:null;
}
