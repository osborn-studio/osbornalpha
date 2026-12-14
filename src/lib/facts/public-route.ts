// src/lib/facts/public-route.ts
// Conventions shared by the public read routes (spec §9): viewer clients (read_facts is security
// invoker, RLS shows anon only status='ok'), the ticker syntax of /api/entities/resolve, issuer
// resolution by TODAY's ownership (asOf applies to facts only), market from the ticker suffix,
// strict parameter parsing (repeated parameter → 400 invalid_parameter:<name>), error bodies
// {error:{code,message}} with no-store, cache headers (past asOf → long shared cache; otherwise
// bounded by the next UTC midnight like the resolve route), and the public row shapes.
// Plan 3 (spec §4.3.5, §4.4): tickerAsOf (default today, future → 400) picks the ticker's owner at
// that date; the answer names the lineage target T (issuerId), its lineage, the cross-issuer
// conflicts withheld from current values, each row's recordedIssuerId and each filing's acceptedAt.
// Note: a past asOf answer is cached for 1h (s-maxage=3600) and can change after a LATER merge (the
// lineage grows); that cache bounds the staleness.
import {countWithheld} from '../company/withheld';
import {mayServe, type ViewerLevel} from '../sources/audience';
import {NextResponse} from 'next/server';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {getServerSupabase} from '../supabase/server';
import {getAnonSupabase} from '../supabase/anon';
import {supabaseTableClient} from '../db/table-client';
import type {TableClient} from '../db/table-client';
import {isCurrentSecurity,resolveIssuer,successCacheControl} from '../entities/resolve';
import {inferCoreMarket,normalizeSecurityTicker} from '../securities/ticker';
import {supabaseFactsDb} from './db';
import type {FactRow,FactsDb,FilingRow,LineageConflict,Market} from './types';

export const TICKER_RE=/^[A-Za-z0-9.\/\-]{1,24}$/;
export const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const utcDate=(d:Date)=>d.toISOString().slice(0,10);
const isCalendarDate=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&(()=>{const ms=Date.parse(`${s}T00:00:00Z`);return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===s;})();
export const marketOfTicker=(t:string):Market=>/\.(SH|SZ|BJ)$/i.test(t)?'CN':'US';

export class QueryError extends Error{constructor(public readonly param:string){super(`invalid_parameter:${param}`);this.name='QueryError';}}
/** Collects the allowed parameters; any of them given twice is an error. Unknown parameters are ignored. */
export function readParams(url:URL,allowed:readonly string[]):Map<string,string>{
 const out=new Map<string,string>();
 for(const k of allowed){const all=url.searchParams.getAll(k);if(all.length>1)throw new QueryError(k);if(all.length===1)out.set(k,all[0]);}
 return out;
}
export function dateParam(p:Map<string,string>,name:string):string|undefined{
 const v=p.get(name);if(v===undefined)return undefined;
 if(!isCalendarDate(v))throw new QueryError(name);return v;
}
export function intParam(p:Map<string,string>,name:string,def:number,max:number):number{
 const v=p.get(name);if(v===undefined)return def;
 if(!/^\d{1,5}$/.test(v)||Number(v)<1||Number(v)>max)throw new QueryError(name);return Number(v);
}
/** Comma list: trimmed, non-empty, unique, each in `allowed` (when given), at most `max` items. */
export function listParam(p:Map<string,string>,name:string,allowed:ReadonlySet<string>|null,max:number):string[]|undefined{
 const v=p.get(name);if(v===undefined)return undefined;
 const items=v.split(',').map(s=>s.trim());
 if(items.length===0||items.length>max||items.some(s=>s===''||(allowed&&!allowed.has(s)))||new Set(items).size!==items.length)throw new QueryError(name);
 return items;
}
/** asOf defaults to today and may not be in the future. */
export function asOfParam(p:Map<string,string>,today:string):string{
 const v=dateParam(p,'asOf');if(v===undefined)return today;
 if(v>today)throw new QueryError('asOf');return v;
}
/** tickerAsOf defaults to today and may not be in the future. */
export function tickerAsOfParam(p:Map<string,string>,today:string):string{
 const v=dateParam(p,'tickerAsOf');if(v===undefined)return today;
 if(v>today)throw new QueryError('tickerAsOf');return v;
}
export function flagParam(p:Map<string,string>,name:string):boolean{
 const v=p.get(name);if(v===undefined)return false;
 if(v!=='1')throw new QueryError(name);return true;
}

export const errorResponse=(code:string,message:string,status:number)=>NextResponse.json({error:{code,message}},{status,headers:{'Cache-Control':'no-store'}});
export const paramErrorResponse=(e:unknown)=>e instanceof QueryError?errorResponse(e.message,`invalid ${e.param}`,400):null;

export interface PublicIssuer{issuerId:string;ticker:string;market:Market;tickerAsOf:string;validFromMethod:string|null}
/** Percent-decoded path segment, or null when malformed. */
export function decodeTicker(raw:string):string|null{try{return decodeURIComponent(raw);}catch{return null;}}
/** US forms (incl. dotted share classes such as BRK.A) and CN .SH/.SZ/.BJ are public; anything else (HK, ...) is not. */
export function publicMarketOf(ticker:string):Market|null{
 if(/\.(SH|SZ|BJ)$/.test(ticker))return 'CN';
 return inferCoreMarket(ticker)==='US'?'US':null;
}
/**
 * Ticker → issuer by ownership AT tickerAsOf (default today; one merge hop is followed by
 * resolveIssuer, so issuerId is the lineage target). resolveIssuer matches the exact upper-cased
 * ticker first and falls back to the normalised one (so BRK.A is never BRK, and 600519 / SH600519 /
 * 600519.SS find 600519.SH). Market, echoed ticker and validFromMethod come from the security row
 * that matches one of those two forms (exact first; for a merged issuer, the source row read
 * directly, current at tickerAsOf); none matching, or a market the facts layer does not serve (HK),
 * is null (→ 404 unknown_ticker). Throws Error('ambiguous_owner') through.
 */
export async function resolvePublicIssuer(tables:TableClient,rawTicker:string,today:string,tickerAsOf:string=today):Promise<PublicIssuer|null>{
 const given=rawTicker.trim().toUpperCase().replace(/\//g,'.');
 const r=await resolveIssuer(tables,{ticker:given},{asOf:tickerAsOf});
 if(!r)return null;
 const core=inferCoreMarket(given);
 const normalised=core?normalizeSecurityTicker(given,core):null;
 const sec=r.securities.find(x=>x.ticker.toUpperCase()===given)??(normalised?r.securities.find(x=>x.ticker.toUpperCase()===normalised):undefined);
 let ticker=sec?.ticker;let validFromMethod:string|null=sec?.valid_from_method??null;
 if(ticker===undefined){
  // Merged issuer: resolveIssuer returned the TARGET's securities. Read the source row directly
  // (exact ticker first; the first form with any rows is authoritative, like the resolver).
  for(const t of normalised&&normalised!==given?[given,normalised]:[given]){
   const rows=await tables.select('issuer_securities',{ticker:t});
   if(rows.length===0)continue;
   const cur=rows.find(x=>isCurrentSecurity(x,tickerAsOf));
   if(cur){ticker=t;validFromMethod=typeof cur.valid_from_method==='string'?cur.valid_from_method:null;}
   break;
  }
 }
 if(ticker===undefined)return null;
 const market=publicMarketOf(ticker);
 return market?{issuerId:r.issuer_id,ticker,market,tickerAsOf,validFromMethod}:null;
}
/** Failure → response: ambiguous ownership is the caller's 409, everything else a logged, code-only 500. */
export function failureResponse(e:unknown,tag:string,internalMessage:string){
 if(e instanceof Error&&e.message==='ambiguous_owner')return errorResponse('ambiguous_ticker','ticker maps to several issuers',409);
 console.error(`[${tag}]`,e instanceof Error?e.message:e);
 return errorResponse('internal',internalMessage,500);
}
/** Only published filings (active generation) are public; staged ones (mapping_gen 0) never are. */
export const isPublished=(f:FilingRow)=>f.mapping_gen>0;

/** Viewer clients; stateRev = fact_state_rev(issuer, market) (anon may execute it; only the version number leaves fact_sync_scope). */
export function publicClients(client:SupabaseClient|Awaited<ReturnType<typeof getServerSupabase>>=getAnonSupabase()):{tables:TableClient;db:FactsDb;stateRev:(issuer:string,market:Market)=>Promise<number>}{
 const sb=client as unknown as SupabaseClient;
 const rpc=(fn:string,args:Record<string,unknown>)=>(sb as unknown as {rpc:(fn:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown;error:{message?:string}|null}>}).rpc(fn,args);
 return {tables:supabaseTableClient(sb),db:supabaseFactsDb(sb),stateRev:async(issuer,market)=>{
  const {data,error}=await rpc('fact_state_rev',{p_issuer:issuer,p_market:market});
  if(error)throw new Error('fact_state_rev_failed');
  const n=Number(data);if(!Number.isFinite(n))throw new Error('fact_state_rev_invalid');return n;
 }};
}

export function successHeaders(now:Date,asOf:string|undefined,empty:boolean):Record<string,string>{
 if(empty)return {'Cache-Control':'no-store'};
 if(asOf!==undefined&&asOf<utcDate(now))return {'Cache-Control':'public, max-age=600, s-maxage=3600'};
 return {'Cache-Control':successCacheControl(now)};
}

/** Metrics whose facts changed visibility since materialisation: nothing is served, shared caches keep it only briefly. */
export const STALE_CACHE_CONTROL='public, max-age=0, s-maxage=30';
/** Fresh materialised metrics can go stale at the next publish: short shared cache only. */
export const FRESH_METRICS_CACHE_CONTROL='public, max-age=0, s-maxage=60';

export type Citation='edgar'|'linked'|'pending';
export const citationOf=(f:FilingRow):Citation=>f.market==='US'?'edgar':f.document_ref?'linked':'pending';
export const publicFiling=(f:FilingRow)=>({filingId:f.filing_id,formType:f.form_type,periodEnd:f.period_end,availableDate:f.available_date,sourceRef:f.source_ref,url:f.url,documentRef:f.document_ref,documentUrl:f.document_url,citation:citationOf(f),acceptedAt:f.accepted_at??null,recordedIssuerId:f.issuer_id});
export const publicFact=(r:FactRow)=>({factId:r.fact_id,concept:r.concept,sourceConcept:r.source_concept,statement:r.statement,periodStart:r.period_start,periodEnd:r.period_end,duration:r.duration,value:r.value_text,unit:r.unit,availableDate:r.available_date,filingId:r.filing_id,disclosureSeq:r.disclosure_seq??null,isCurrent:r.is_current??null,isRevision:r.is_revision??null,mappingGen:r.mapping_gen,rawHash:r.raw_hash,recordedIssuerId:r.issuer_id});
export const publicConflict=(c:LineageConflict)=>({key:c.key,availableDate:c.available_date,factIds:c.fact_ids});
export const publicResolution=(i:PublicIssuer)=>({tickerAsOf:i.tickerAsOf,issuerId:i.issuerId,validFromMethod:i.validFromMethod});
/** Published filings of every lineage member (spec §4.4), newest available_date first, then filing_id (the order filingsOfIssuer gives one issuer). */
export async function lineageFilings(db:FactsDb,lineage:readonly string[],market:Market,opts:{from?:string;to?:string}={}):Promise<FilingRow[]>{
 const all=(await Promise.all(lineage.map(i=>db.filingsOfIssuer(i,market,opts)))).flat().filter(isPublished);
 return all.sort((a,b)=>a.available_date<b.available_date?1:a.available_date>b.available_date?-1:a.filing_id<b.filing_id?-1:a.filing_id>b.filing_id?1:0);
}

// Both raw facts and metric inputs refer to a published filing. Missing provenance fails closed.
export function filterByFiling<T>(rows: T[], filings: FilingRow[], viewer: ViewerLevel,
  inputsOf: (row: T) => readonly {filing_id: string}[], restricted = 0) {
  const allowed = new Set(filings.filter(f => mayServe(f.source, 'financial_facts', viewer)).map(f => f.filing_id));
  const visible = viewer === 'admin' ? rows : rows.filter(row => {
    const inputs = inputsOf(row);
    return inputs.length > 0 && inputs.every(input => allowed.has(input.filing_id));
  });
  // Before RLS the same withheld rows can be present in both reads.
  const sourceRestricted = Math.max(restricted, rows.length - visible.length);
  return {
    visible, withheld: countWithheld([], sourceRestricted),
    responseHeaders: (publicHeaders: Record<string, string>) => viewer === 'anon' && !sourceRestricted
      ? publicHeaders : {'Cache-Control': 'private, no-store'},
  };
}
