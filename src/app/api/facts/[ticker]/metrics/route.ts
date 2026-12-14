// src/app/api/facts/[ticker]/metrics/route.ts
// Public derived metrics (spec §9; plan 3 §4.4, T8). Without asOf: the materialized
// financial_metrics rows of the lineage target T for the current FORMULA_VERSION, served only when
// the lineage members and their state_revs read before and after the metrics read are identical
// and every row's based_on_lineage equals that vector; any mismatch or an unstable read →
// metrics:[], stale:true, STALE_CACHE_CONTROL (never recomputed inline: the visibility paths
// re-materialise). With asOf: a live deriveLineageMetrics over the read_facts_lineage envelope
// (asOf replay), basedOnRev = T's rev, basedOnLineage = the envelope vector. Metric names are
// validated per market; tickerAsOf picks the ticker's owner at that date. `conflicts` = the cross-issuer
// conflicts withheld from current values (same shape as the facts route), read from a
// read_facts_lineage call inside the same before/after bracket (live branch: the envelope itself).
import {getServerSupabase} from '@/lib/supabase/server';
import {metricsPage} from '@/lib/facts/public-query';
import {restrictedCount} from '@/lib/facts/restricted-count';
import {viewerLevel} from '@/lib/sources/audience';
import {NextResponse} from 'next/server';
import {MAPPING_GEN} from '@/lib/facts/concepts';
import {FORMULA_VERSION,metricNames} from '@/lib/facts/derive';
import {FRESH_METRICS_CACHE_CONTROL,STALE_CACHE_CONTROL,QueryError,TICKER_RE,dateParam,decodeTicker,errorResponse,failureResponse,filterByFiling,intParam,listParam,paramErrorResponse,publicClients,publicConflict,publicResolution,readParams,resolvePublicIssuer,successHeaders,tickerAsOfParam,utcDate} from '@/lib/facts/public-route';
import type {MetricRow} from '@/lib/facts/types';

export const dynamic='force-dynamic';
const PARAMS=['metrics','from','to','asOf','limit','tickerAsOf'] as const;
const ALL_METRICS=new Set<string>([...metricNames('US'),...metricNames('CN')]);
const DEFAULT_LIMIT=200,MAX_LIMIT=1000;
const publicMetric=(m:MetricRow)=>({metric:m.metric,periodStart:m.period_start,periodEnd:m.period_end,duration:m.duration,value:m.value,unit:m.unit,inputUnit:m.input_unit,basis:m.basis,inputs:m.inputs,basedOnRev:m.based_on_rev,basedOnLineage:m.based_on_lineage});

export async function GET(req:Request,{params}:{params:Promise<{ticker:string}>}){
 const now=new Date();const today=utcDate(now);
 const {ticker:raw}=await params;const ticker=decodeTicker(raw);
 if(ticker===null||!TICKER_RE.test(ticker))return errorResponse('invalid_parameter:ticker','invalid ticker',400);
 let p:Map<string,string>,from:string|undefined,to:string|undefined,asOf:string|undefined,limit:number,tickerAsOf:string;
 try{
  p=readParams(new URL(req.url),PARAMS);
  from=dateParam(p,'from');to=dateParam(p,'to');asOf=dateParam(p,'asOf');limit=intParam(p,'limit',DEFAULT_LIMIT,MAX_LIMIT);tickerAsOf=tickerAsOfParam(p,today);
  if(asOf!==undefined&&asOf>today)throw new QueryError('asOf');
  listParam(p,'metrics',ALL_METRICS,ALL_METRICS.size);   // syntax and vocabulary of either market first: a bad value is 400 even for an unknown ticker
 }catch(e){const r=paramErrorResponse(e);if(r)return r;throw e;}
 try{
  const viewer=await viewerLevel();
  const {tables,db}=publicClients(viewer==='anon'?undefined:await getServerSupabase());
  const issuer=await resolvePublicIssuer(tables,ticker,today,tickerAsOf);
  if(!issuer)return errorResponse('unknown_ticker','no issuer for ticker',404);
  let metrics:string[]|undefined;
  try{metrics=listParam(p,'metrics',new Set(metricNames(issuer.market)),metricNames(issuer.market).length);}
  catch(e){const r=paramErrorResponse(e);if(r)return r;throw e;}
  const target=issuer.issuerId;
  const lineage=await db.lineageOf(target);
  const query={kind:'metrics',target,lineage,market:issuer.market,today,asOf,metrics,from,to,limit} as const;
  const {rows,filings,truncated,stale,conflicts}=await metricsPage(db,query);
  const restricted=viewer==='admin'||stale?0:await restrictedCount(viewer,query);
  const {visible,withheld,responseHeaders}=filterByFiling(rows,filings,viewer,m=>m.inputs,restricted);
  const body={withheld,issuerId:target,ticker:issuer.ticker,market:issuer.market,asOf:asOf??null,mappingGen:MAPPING_GEN,formulaVersion:FORMULA_VERSION,truncated,stale,lineage,resolution:publicResolution(issuer),conflicts:conflicts.map(publicConflict),metrics:visible.map(publicMetric)};
  return NextResponse.json(body,{headers:responseHeaders(stale?{'Cache-Control':STALE_CACHE_CONTROL}:asOf===undefined&&rows.length>0?{'Cache-Control':FRESH_METRICS_CACHE_CONTROL}:successHeaders(now,asOf,rows.length===0||truncated))});
 }catch(e){return failureResponse(e,'facts/metrics','metrics read failed');}
}
