// src/lib/industry/load-a-share.ts
// A-share whole-universe issuer load (spec §4.7, V10 call signatures, V11 issuers_cninfo_idx). Does NOT use
// upsertIssuerByIdentifiers (it requires LEI/CIK/USCI). Per stock_basic row of the a_stock universe:
//  1. orgId = lookupOrgId(symbol) (巨潮 topSearch, landed collectors/cninfo.ts::resolveOrgId; paced here,
//     resolveOrgId itself does not pace); none → skipped_summary(no_org_id).
//  2. match: (a) issuers.cninfo_org_id = orgId; (b) the issuer owning the CURRENT issuer_securities row of
//     ts_code: null cninfo_org_id → backfilled (guarded update + provenance), a different one → no write,
//     correct_identifier claim (claim/1) on the issuer of that security + skipped_summary(org_id_mismatch); (c) new issuer
//     {canonical_name_zh: fullname ?? name, cninfo_org_id, status active}; a 23505 from issuers_cninfo_idx
//     (concurrent creator) → re-read and continue as (a).
//  3. attachSecurity(tables,{issuer_id, ticker: ts_code, share_class 'A', is_primary true, valid_from: list_date ??
//     observed date, valid_from_method listing_date | first_observed, source 'tushare:stock_basic', provenance
//     {valid_from: stock_basic row evidence}}) (plan 3: provenance passes the public whitelist, so the listing
//     evidence lives under the valid_from key): 'duplicate' never backfills valid_from or rewrites provenance (spec 3
//     backfill-windows owns that) — instead, when stock_basic supplies a list_date the existing row does not carry as an
//     evidenced valid_from (method ≠ listing_date or a different date), an evidence_only claim (suggested_op
//     backdate_window, the admin amend path) keeps that evidence; fileClaim dedupes reruns onto the pending claim; 'conflict' (another issuer holds the ticker) → attach_security claim (claim/1,
//     id_type ticker, source 'tushare:stock_basic') + skipped_summary(claim_pending). The issuer already holds another
//     current A-share ticker (code change) → not attached, evidence_only claim (suggested_op attach_security) +
//     skipped_summary(claim_pending).
//  4. list_status 'D' → skipped_summary(delisted) only (window closing is spec 3's valid_to_method='delisting'); the delist_date
//     is persisted in industry_security_delistings (delistings.ts: first evidence kept, a changed date updates + quarantines delist_date_changed).
//  5. receipt producer 'load-a-share', dataset 'issuers.a_stock', recordAttempt cadence daily (cron 30 22 * * *).
// Fast path: a ts_code whose current security row belongs to an issuer that already has a cninfo_org_id is a
// duplicate without a network lookup (re-checking orgIds is the job of a full run: opts.recheckOrgIds).
// Outcome per row: inserted (security attached), duplicates (already attached), skipped (reason, informational),
// failed (exception). Issuer creations/backfills are reported in `issuers` (not BatchCounts).
import {DATASETS} from '../dq/datasets';
import {randomUUID} from 'node:crypto';
import {TableError,callRpc,selectAll} from '../db/table-client';
import type {Row,TableClient} from '../db/table-client';
import type {BatchCounts,BatchError,BatchStatus,TriggeredBy} from '../dq/batches';
import {emptyCounts,finishBatch,startBatch} from '../dq/batches';
import {recordAttempt} from '../dq/freshness';
import {buildClaimDetail,claimEvidence,fileClaim} from '../entities/claims';
import type {ClaimEvidence} from '../entities/types';
import {attachSecurity} from '../entities/securities';
import {isCurrentSecurity} from '../entities/resolve';
import {errorMessage,partialLoaderOutcome,summarizeSkips,withSkippedSummary} from '../entities/load-sec';
import {resolveOrgId} from '../research/ingest/collectors/cninfo';
import type {OrgLookup} from '../research/ingest/collectors/cninfo';
import type {IndustryDeps} from './types-us';
import {validateAShareTickers} from './a-share-selection';
import {persistDelistings,scanDelistings} from './delistings';
import type {DelistingScan} from './delistings';
import type {SnapshotCapture,StockBasicRow,TusharePage} from './providers/tushare-industry';
import {IndustryProviderError,TUSHARE_MIN_INTERVAL_MS,defaultTushareCall,fetchStockBasic,ymdToIso} from './providers/tushare-industry';

export const A_SHARE_DATASET=DATASETS.issuers.aStock;
const TARGETED_A_SHARE_DATASET=DATASETS.issuers.targeted;
export const A_SHARE_PRODUCER='load-a-share';
export const STOCK_BASIC_SOURCE='tushare:stock_basic';
export const CNINFO_SOURCE='cninfo:topSearch';
export const ORG_LOOKUP_INTERVAL_MS=500;
const TS_CODE=/^(\d{6})\.(SH|SZ|BJ)$/;
const B_SHARE=/^(900\d{3}\.SH|200\d{3}\.SZ)$/;
const CN_TICKER=/^\d{6}\.(SH|SZ|BJ)$/;

export interface AShareCandidate{ts_code:string;symbol:string;name_zh:string;list_date:string|null;exchange:string|null;list_status:string}
export interface AShareLoadPlan{observedDate:string;candidates:AShareCandidate[];skipped:string[];rejected:string[];fetched:number}

/** Pure: stock_basic rows (all list statuses) + the active a_stock universe → candidates, skips, rejects. */
export function planAShareLoad(rows:StockBasicRow[],universe:ReadonlySet<string>,observedDate:string):AShareLoadPlan{
 const plan:AShareLoadPlan={observedDate,candidates:[],skipped:[],rejected:[],fetched:rows.length};
 const seen=new Set<string>();
 for(const r of rows){
  const ts=(r.ts_code??'').trim().toUpperCase();
  const m=TS_CODE.exec(ts);
  if(!m){plan.rejected.push(`rejected_ts_code:${r.ts_code}`);continue;}
  if(seen.has(ts)){plan.skipped.push(`repeated_row:${ts}`);continue;}
  seen.add(ts);
  if(r.list_status==='D'){
   // delisted only with a delist_date; a 'D' row without one is anomalous evidence and is rejected, never attached as listed
   if(r.delist_date?.trim()){plan.skipped.push(`delisted:${ts}`);continue;}
   plan.rejected.push(`rejected_delist_date:${ts}`);continue;
  }
  if(B_SHARE.test(ts)){plan.skipped.push(`b_share:${ts}`);continue;}
  if(!universe.has(ts)){plan.skipped.push(`not_in_universe:${ts}`);continue;}
  const listDate=ymdToIso(r.list_date);
  if(listDate===undefined){plan.rejected.push(`rejected_list_date:${ts}`);continue;}
  const name=r.fullname?.trim()||r.name?.trim();
  if(!name){plan.rejected.push(`rejected_name:${ts}`);continue;}
  plan.candidates.push({ts_code:ts,symbol:r.symbol?.trim()||m[1],name_zh:name,list_date:listDate,exchange:r.exchange??null,list_status:r.list_status??'L'});
 }
 return plan;
}

/** The stock_basic page that carried a ts_code: its response sha256 (raw_hash) and a locator (snapshot path when stored). */
export interface StockBasicPageRef{sha256:string;locator:string}
export interface AShareApplyOptions{batchId:string;observedAt:string;lookupOrgId:(symbol:string)=>Promise<OrgLookup|null>;sleep?:(ms:number)=>Promise<void>;maxLookups?:number;recheckOrgIds?:boolean;pageRefs?:ReadonlyMap<string,StockBasicPageRef>}

/** ts_code → the first page carrying it (pages in fetch order L, P, D). */
export function stockBasicPageRefs(pages:readonly TusharePage<StockBasicRow>[]):Map<string,StockBasicPageRef>{
 const out=new Map<string,StockBasicPageRef>();
 for(const p of pages){
  const tickerParam=p.params.ts_code===undefined?'':`:ts_code=${String(p.params.ts_code)}`;
  const locator=p.snapshot?`${p.snapshot.bucket}/${p.snapshot.path}`:`tushare:${p.api}:list_status=${String(p.params.list_status??'')}${tickerParam}:offset=${p.offset}`;
  for(const r of p.rows){const ts=(r.ts_code??'').trim().toUpperCase();if(ts&&!out.has(ts))out.set(ts,{sha256:p.raw_hash,locator});}
 }
 return out;
}
export interface AShareApplyResult{counts:BatchCounts;errors:BatchError[];skippedSummary:Record<string,number>;rejectedSummary:Record<string,number>;issuers:{created:number;backfilled:number};lookups:number}

const str=(v:unknown)=>typeof v==='string'&&v.length>0?v:null;
/** Public-safe valid_from evidence of a newly attached row (plan 3 whitelist: the single provenance key valid_from). */
const validFromEvidence=(c:AShareCandidate,asOf:string,observedAt:string)=>({valid_from:{source:STOCK_BASIC_SOURCE,as_of:asOf,observed_at:observedAt,
 row:{ts_code:c.ts_code,list_date:c.list_date,exchange:c.exchange,list_status:c.list_status}}});
/** claim/1 evidence for a stock_basic candidate row / a cninfo lookup hit (sha256 over the canonical record). */
const stockBasicEvidence=(c:AShareCandidate,observedAt:string,ref?:StockBasicPageRef):ClaimEvidence=>ref&&/^[0-9a-f]{64}$/.test(ref.sha256)
 ?{source:STOCK_BASIC_SOURCE,as_of:observedAt.slice(0,10),evidence_sha256:ref.sha256,locator:ref.locator,note:`ts_code=${c.ts_code}`}
 :claimEvidence({source:STOCK_BASIC_SOURCE,asOf:observedAt,record:c,locator:`stock_basic:${c.ts_code}`});
/**
 * An existing security whose valid_from is not the stock_basic list_date as an evidenced listing date: files (or, on a
 * rerun, appends to) an evidence_only claim suggesting backdate_window. Never writes the row (spec 3 owns windows).
 */
async function suggestBackdate(tables:TableClient,row:Row,c:AShareCandidate,observedAt:string,ref?:StockBasicPageRef):Promise<void>{
 if(c.list_date===null)return;
 const from=String(row.valid_from);
 if(row.valid_from_method==='listing_date'&&from===c.list_date)return;
 const issuerId=String(row.issuer_id);
 await fileClaim(tables,{issuer_id:issuerId,id_type:'ticker',value:c.ts_code,source:STOCK_BASIC_SOURCE,op:'evidence_only',
  detail:buildClaimDetail({evidence_kind:'provider_mapping',target:{issuer_id:issuerId},
   params:{suggested_op:'backdate_window',ticker:c.ts_code,valid_from:from,current_valid_from_method:row.valid_from_method??null,list_date:c.list_date,exchange:c.exchange,list_status:c.list_status,
    note:c.list_date<from?'stock_basic list_date precedes valid_from':'stock_basic list_date differs from valid_from (not earlier: check the source)'},
   evidence:stockBasicEvidence(c,observedAt,ref)})});
}
const cninfoEvidence=(symbol:string,hit:OrgLookup,observedAt:string):ClaimEvidence=>claimEvidence({source:CNINFO_SOURCE,asOf:observedAt,record:{symbol,...hit},locator:`topSearch:keyWord=${symbol}`});
const isUniqueViolation=(e:unknown)=>e instanceof TableError&&e.code==='23505';

async function issuerByOrgId(tables:TableClient,orgId:string):Promise<Row|null>{
 return (await tables.select('issuers',{cninfo_org_id:orgId},{limit:1}))[0]??null;
}
/** The issuer owning ts_code's current security row (landed validity predicate), with that row. */
async function currentOwner(tables:TableClient,ts:string,today:string):Promise<{issuer:Row;security:Row}|null>{
 const sec=(await tables.select('issuer_securities',{ticker:ts})).find(r=>isCurrentSecurity(r,today));
 if(!sec)return null;
 const issuer=(await tables.select('issuers',{issuer_id:String(sec.issuer_id)},{limit:1}))[0];
 return issuer?{issuer,security:sec}:null;
}

/** Writes the plan (spec §4.7 steps 1–4). The caller owns the batch. */
export async function applyAShareLoad(tables:TableClient,plan:AShareLoadPlan,opts:AShareApplyOptions):Promise<AShareApplyResult>{
 const counts=emptyCounts();counts.fetched=plan.fetched;
 const errors:BatchError[]=[];const skips=[...plan.skipped];
 const issuers={created:0,backfilled:0};
 const wait=opts.sleep??((ms:number)=>new Promise<void>(r=>setTimeout(r,ms)));
 const maxLookups=opts.maxLookups??Number.POSITIVE_INFINITY;
 const today=plan.observedDate;
 let lookups=0;
 for(const c of plan.candidates){
  try{
   const owner=await currentOwner(tables,c.ts_code,today);
   if(owner&&owner.issuer.status==='active'&&str(owner.issuer.cninfo_org_id)&&!opts.recheckOrgIds){   // fast path, no network
    await suggestBackdate(tables,owner.security,c,opts.observedAt,opts.pageRefs?.get(c.ts_code));
    counts.duplicates++;continue;
   }
   if(lookups>=maxLookups){skips.push(`lookup_deferred:${c.ts_code}`);continue;}
   if(lookups>0)await wait(ORG_LOOKUP_INTERVAL_MS);
   lookups++;
   const hit=await opts.lookupOrgId(c.symbol);
   if(!hit){skips.push(`no_org_id:${c.ts_code}`);continue;}
   const orgId=hit.orgId;
   // (a) / (b) / (c)
   let issuer=await issuerByOrgId(tables,orgId);
   if(!issuer&&owner){
    const stored=str(owner.issuer.cninfo_org_id);
    if(stored&&stored!==orgId){
     const id=String(owner.issuer.issuer_id);
     await fileClaim(tables,{issuer_id:id,id_type:'cninfo_org_id',value:orgId,source:CNINFO_SOURCE,op:'correct_identifier',
      detail:buildClaimDetail({evidence_kind:'provider_mapping',target:{issuer_id:id},params:{expected_current:stored,new_value:orgId},evidence:cninfoEvidence(c.symbol,hit,opts.observedAt)})});
     skips.push(`org_id_mismatch:${c.ts_code}`);continue;
    }
    // backfill a null cninfo_org_id through the guarded plan-3 writer (one locked UPDATE, provenance key merged);
    // a lost race (row changed or orgId taken: 'conflict') re-reads by orgId
    const id=String(owner.issuer.issuer_id);
    const out=await callRpc(tables,'set_issuer_identifier',{p_issuer:id,p_column:'cninfo_org_id',p_value:orgId,p_provenance:{source:CNINFO_SOURCE,observed_at:opts.observedAt}});
    if(out==='written'){issuers.backfilled++;issuer={...owner.issuer,cninfo_org_id:orgId};}
    else{
     issuer=await issuerByOrgId(tables,orgId);
     if(!issuer){skips.push(`issuer_not_active:${c.ts_code}`);continue;}
    }
   }
   if(!issuer){
    const now=opts.observedAt;
    const row:Row={issuer_id:randomUUID(),canonical_name_zh:c.name_zh,canonical_name_en:null,country_code:null,lei:null,cik:null,usci:null,cninfo_org_id:orgId,
     hkex_stock_code_primary:null,status:'active',merged_into:null,created_at:now,updated_at:now,
     provenance:{cninfo_org_id:{source:CNINFO_SOURCE,observed_at:now},canonical_name_zh:{source:STOCK_BASIC_SOURCE,observed_at:now}}};
    try{await tables.insert('issuers',row);issuer=row;issuers.created++;}
    catch(e){
     if(!isUniqueViolation(e))throw e;
     issuer=await issuerByOrgId(tables,orgId);   // issuers_cninfo_idx: a concurrent creator won → continue as (a)
     if(!issuer)throw e;
    }
   }
   const issuerId=String(issuer.issuer_id);
   if(issuer.status!=='active'){skips.push(`issuer_not_active:${c.ts_code}`);continue;}
   // code change: the issuer already has another current A-share ticker → never auto-attach a second one
   const other=(await tables.select('issuer_securities',{issuer_id:issuerId})).find(r=>isCurrentSecurity(r,today)&&CN_TICKER.test(String(r.ticker))&&!B_SHARE.test(String(r.ticker))&&String(r.ticker)!==c.ts_code);
   const validFrom=c.list_date??today;
   const validFromMethod=c.list_date?'listing_date':'first_observed';
   if(other){
    await fileClaim(tables,{issuer_id:issuerId,id_type:'ticker',value:c.ts_code,source:STOCK_BASIC_SOURCE,op:'evidence_only',
     detail:buildClaimDetail({evidence_kind:'provider_mapping',target:{issuer_id:issuerId},
      params:{suggested_op:'attach_security',note:`issuer holds current A-share ticker ${String(other.ticker)} (code change?)`},evidence:stockBasicEvidence(c,opts.observedAt,opts.pageRefs?.get(c.ts_code))})});
    skips.push(`claim_pending:${c.ts_code}`);continue;
   }
   const res=await attachSecurity(tables,{issuer_id:issuerId,ticker:c.ts_code,share_class:'A',is_primary:true,valid_from:validFrom,valid_from_method:validFromMethod,
    source:STOCK_BASIC_SOURCE,provenance:validFromEvidence(c,today,opts.observedAt)});
   if(res==='inserted')counts.inserted++;
   else if(res==='duplicate'){
    const mine=(await tables.select('issuer_securities',{issuer_id:issuerId,ticker:c.ts_code})).find(r=>isCurrentSecurity(r,today));
    if(mine)await suggestBackdate(tables,mine,c,opts.observedAt,opts.pageRefs?.get(c.ts_code));
    counts.duplicates++;
   }
   else{
    await fileClaim(tables,{issuer_id:issuerId,id_type:'ticker',value:c.ts_code,source:STOCK_BASIC_SOURCE,op:'attach_security',
     detail:buildClaimDetail({evidence_kind:'provider_mapping',target:{issuer_id:issuerId},
      params:{share_class:'A',valid_from:validFrom,valid_from_method:validFromMethod,source:STOCK_BASIC_SOURCE,note:'ticker_held_by_other_issuer'},evidence:stockBasicEvidence(c,opts.observedAt,opts.pageRefs?.get(c.ts_code))})});
    skips.push(`claim_pending:${c.ts_code}`);
   }
  }catch(e){counts.failed++;errors.push({code:'a_share_error',key:c.ts_code,message:errorMessage(e)});}
 }
 const skippedSummary=summarizeSkips(skips);
 const rejectedSummary=summarizeSkips(plan.rejected);
 return {counts,errors:withSkippedSummary(errors,skippedSummary,rejectedSummary),skippedSummary,rejectedSummary,issuers,lookups};
}

export interface RunLoadAShareOptions{apply:boolean;tickers?:readonly string[];triggeredBy?:TriggeredBy;today?:string;maxLookups?:number;recheckOrgIds?:boolean;lookupOrgId?:(symbol:string)=>Promise<OrgLookup|null>;sleep?:(ms:number)=>Promise<void>;snapshots?:SnapshotCapture}
export interface RunLoadAShareResult{status:BatchStatus|'dry_run';batchId:string|null;plan:{candidates:number;skipped:Record<string,number>;rejected:Record<string,number>};apply:AShareApplyResult|null;exitCode:0|1}

/** Reads the active a_stock universe (security_universe_memberships; PK (ticker, universe) → ticker unique within it). */
export async function aStockUniverse(tables:TableClient):Promise<Set<string>>{
 return new Set((await selectAll(tables,'security_universe_memberships',{universe:'a_stock',is_active:true},'ticker')).map(r=>String(r.ticker).trim().toUpperCase()));
}

/** Apply opens a batch before fetching so failed preflights are receipted. Only full runs record dataset freshness. */
export async function runLoadAShare(deps:IndustryDeps,opts:RunLoadAShareOptions):Promise<RunLoadAShareResult>{
 validateAShareTickers(opts.tickers);
 const selected=opts.tickers===undefined?undefined:[...opts.tickers];
 if(opts.apply&&!deps.codeVersion)throw new Error('code_version_missing');
 const call=deps.tushare??defaultTushareCall({fetch:deps.fetch});
 const now=deps.now();const today=opts.today??now.toISOString().slice(0,10);
 const batchId=opts.apply?(await startBatch(deps.tables,{producer:A_SHARE_PRODUCER,dataset:selected?TARGETED_A_SHARE_DATASET:A_SHARE_DATASET,
  codeVersion:deps.codeVersion!,triggeredBy:opts.triggeredBy??'script',...(selected?{toolVersions:{tickers:selected.join(',')}}:{})})).batchId:null;
 const fail=async(e:unknown,fetched:number,candidates:number)=>{
  await finishBatch(deps.tables,batchId!,{counts:{...emptyCounts(),fetched,failed:Math.max(1,candidates)},errors:[{code:e instanceof IndustryProviderError?e.code:'a_share_error',message:errorMessage(e)}]},deps.now());
  if(!selected)await recordAttempt(deps.tables,A_SHARE_DATASET,{ok:false,cadence:'daily',now:deps.now()});
 };
 let plan:AShareLoadPlan;let pageRefs=new Map<string,StockBasicPageRef>();let scan:DelistingScan={inputs:[],missing:[]};
 try{
  const pages:TusharePage<StockBasicRow>[]=[];
  const fetchOptions={sleep:opts.sleep,now:deps.now,snapshots:batchId?opts.snapshots:undefined};
  const wait=opts.sleep??((ms:number)=>new Promise<void>(r=>setTimeout(r,ms)));
  for(const listStatus of ['L','P','D'] as const)for(const tsCode of selected??[undefined]){
   if(selected&&pages.length>0)await wait(TUSHARE_MIN_INTERVAL_MS);
   pages.push(...await fetchStockBasic(call,{listStatus,tsCode},fetchOptions));
  }
  scan=scanDelistings(pages);
  pageRefs=stockBasicPageRefs(pages);
  plan=planAShareLoad(pages.flatMap(p=>p.rows),await aStockUniverse(deps.tables),today);
  if(selected){
   const eligible=new Set(plan.candidates.map(c=>c.ts_code));
   const delisted=new Set([...scan.inputs.map(r=>r.ts_code),...scan.missing]);
   const invalid=selected.filter(t=>!eligible.has(t)||delisted.has(t));
   if(invalid.length)throw new Error(`explicit_ticker_not_eligible: ${invalid.join(',')} (absent, rejected, delisted or outside active a_stock universe)`);
  }
 }catch(e){
  if(batchId)await fail(e,0,0);
  throw e;
 }
 const planSummary={candidates:plan.candidates.length,skipped:summarizeSkips(plan.skipped),rejected:summarizeSkips(plan.rejected)};
 if(!batchId)return {status:'dry_run',batchId:null,plan:planSummary,apply:null,exitCode:0};
 // K4: the delisting dates (stock_basic 'D' pass) are persisted with their page evidence; failures and changed dates become batch errors
 const delistErrors:BatchError[]=[];
 if(!selected)await persistDelistings(deps,batchId,A_SHARE_DATASET,scan,delistErrors);
 let result:AShareApplyResult;
 try{
  result=await applyAShareLoad(deps.tables,plan,{batchId,observedAt:now.toISOString(),lookupOrgId:opts.lookupOrgId??(symbol=>resolveOrgId(symbol,{fetch:deps.fetch})),sleep:opts.sleep,maxLookups:opts.maxLookups,recheckOrgIds:opts.recheckOrgIds,pageRefs});
 }catch(e){
  await fail(e,plan.fetched,plan.candidates.length);
  throw e;
 }
 result.errors.push(...delistErrors);
 if(selected&&result.counts.inserted+result.counts.duplicates<selected.length)
  result.errors.push({code:'explicit_ticker_unresolved',message:'At least one selected ticker did not land or match an existing security; see skipped summary and row errors.'});
 const status=await finishBatch(deps.tables,batchId,{counts:result.counts,errors:result.errors},deps.now());
 const outcome=partialLoaderOutcome(status,result.counts,result.rejectedSummary);
 if(!selected)await recordAttempt(deps.tables,A_SHARE_DATASET,{ok:outcome.ok,cadence:'daily',now:deps.now(),detail:{issuers:result.issuers,lookups:result.lookups}});
 return {status,batchId,plan:planSummary,apply:result,exitCode:selected&&status!=='success'?1:outcome.exitCode};
}
