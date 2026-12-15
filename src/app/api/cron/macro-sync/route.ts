// One official US sync. Keep the historical DQ dataset identifier for continuity.
// backfillYear selects one repeatable calendar year. No DB access in preview.
import {OFFICIAL} from '@/lib/macro/current-types';
import {parseOfficial} from '@/lib/macro/parsers/official';
import {officialFetcher,OfficialError,VERSION,windowsOf} from '@/lib/macro/providers/official';
import {DATASETS} from '@/lib/dq/datasets';
import {collectableSeriesOf} from '@/lib/macro/series-registry';
import type {AnySeriesDef} from '@/lib/macro/display-catalog';
import {NextResponse} from 'next/server';
import {startBatch} from '@/lib/dq/batches';
import type {BatchError} from '@/lib/dq/batches';
import {recordAttempt} from '@/lib/dq/freshness';
import {resolveCodeVersion} from '@/lib/facts/deps';
import {authorizedCronRequest} from '@/lib/observability/cron-auth';
import {DISPLAY_CATALOG,DISPLAY_CATALOG_VERSION} from '@/lib/macro/display-catalog';
import {CATALOG_VERSION,MACRO_CATALOG} from '@/lib/macro/current-catalog';
import {productionMacroDeps} from '@/lib/macro/deps';
import type {MacroDeps} from '@/lib/macro/deps';
import {IngestAbort,abortError,addCounts,batchFinalizeInput,deriveAndWrite,emptyChunkCounts,ingestEvidence} from '@/lib/macro/ingest';
import type {IngestReceipt} from '@/lib/macro/ingest';
import {MACRO_RULES_VERSION} from '@/lib/macro/quality';
import {publishRegion} from '@/lib/macro/snapshots';
import type {EvidenceInput,ParsedPoint} from '@/lib/macro/current-types';

export const dynamic='force-dynamic';
export const maxDuration=300;
const DEADLINE_MS=240_000,SAMPLE=3;
const NO_STORE={'Cache-Control':'no-store'};
const err=(code:string,message:string,status:number)=>NextResponse.json({error:{code,message}},{status,headers:NO_STORE});
const errCode=(e:unknown)=>e instanceof OfficialError?e.message:'fetch_failed';
const publicErrors=(errors:BatchError[])=>errors.map(e=>e.key===undefined?{code:e.code}:{code:e.code,key:e.key});

/** Fetch + parse only. Must never touch deps.db, deps.evidence or deps.tables. */
async function preview(deps:MacroDeps,defs:AnySeriesDef[],signal:AbortSignal,year?:number){
 const fetchEvidence=officialFetcher(deps,signal,true);
 const series=[];let fetched=0;
 for(const def of defs)for(const {from,to} of windowsOf(def,deps.now().toISOString().slice(0,10),year)){
  try{
   const evidence=await fetchEvidence(def,from,to);
   const parsed=parseOfficial(def,evidence.bytes,from,to);
   fetched+=parsed.length;
   series.push({series_id:def.id,code:def.source!.seriesKey,points:parsed.length,first:parsed[0]?.periodEnd??null,last:parsed[parsed.length-1]?.periodEnd??null,
    sample:parsed.slice(-SAMPLE).map(p=>({period_end:p.periodEnd,value_text:p.valueText})),sha256:evidence.sha256,bytes:evidence.bytes.byteLength});
  }catch(e){series.push({series_id:def.id,code:def.source!.seriesKey,error:errCode(e)});}
 }
 return NextResponse.json({ok:series.every(s=>!('error' in s)),preview:true,catalogVersion:CATALOG_VERSION,counts:{fetched},series},{status:200,headers:NO_STORE});
}

async function sync(deps:MacroDeps,defs:AnySeriesDef[],codeVersion:string,signal:AbortSignal,year?:number){
 const fetchEvidence=officialFetcher(deps,signal,false);
 const today=deps.now().toISOString().slice(0,10);
 await deps.db.upsertCatalog(MACRO_CATALOG,CATALOG_VERSION,MACRO_RULES_VERSION);
 await deps.db.upsertCatalog(DISPLAY_CATALOG,DISPLAY_CATALOG_VERSION,MACRO_RULES_VERSION);
 const {batchId}=await startBatch(deps.tables,{producer:'ts-fred',dataset:DATASETS.macro.fred,codeVersion,triggeredBy:'cron',
  toolVersions:{fetcher:VERSION,parser:VERSION,catalog:CATALOG_VERSION,rules:MACRO_RULES_VERSION}});
 let native=emptyChunkCounts(),nativeUsable=0,derivedCounts=emptyChunkCounts(),counts=emptyChunkCounts();const errors:BatchError[]=[];
 // 四轮 P2-2: aggregates move after EVERY completed receipt, and an aborted call's partial (its committed outcomes) is merged
 // exactly once — the call never returned a receipt — so a forced failure finalizes the counts as they were committed.
 const take=(rec:IngestReceipt,phase:'native'|'derived')=>{
  if(phase==='native'){native=addCounts(native,rec.counts);nativeUsable+=rec.usable;}else derivedCounts=addCounts(derivedCounts,rec.counts);
  counts=addCounts(counts,rec.counts);errors.push(...rec.errors);
 };
 // T7-3: a series that failed to fetch or parse counts once, natively and in the aggregate
 const failSeries=(code:string,key:string,message?:string)=>{native.failed+=1;counts.failed+=1;errors.push(message===undefined?{code,key}:{code,key,message});};
 const settle=async(phase:'native'|'derived',call:()=>Promise<IngestReceipt>)=>{
  let rec:IngestReceipt;
  try{rec=await call();}catch(e){if(e instanceof IngestAbort&&e.partial)take(e.partial,phase);throw e;}
  take(rec,phase);
 };
 try{
  for(const def of defs)for(const {from,to} of windowsOf(def,today,year)){
   let evidence:EvidenceInput;
   try{evidence=await fetchEvidence(def,from,to);}
   catch(e){failSeries(errCode(e),def.id);continue;}
   let parsed:ParsedPoint[];
   try{parsed=parseOfficial(def,evidence.bytes,from,to);}
   catch(e){
    // T7-1: keep the fetched bytes + retrieval for investigation / replay (an empty parse stores evidence and receipt, writes nothing)
    let retrievalId='unstored';
    try{
     const stored=await ingestEvidence(deps,{batchId,adapter:evidence.adapter,retrievals:[{evidence,parsed:[]}]});
     retrievalId=stored.retrievalIds[0]??'unstored';
    }catch(x){if(x instanceof IngestAbort)throw x;}
    failSeries('parse_failed',def.id,`retrieval ${retrievalId}: parse failed`);
    continue;
   }
   await settle('native',()=>ingestEvidence(deps,{batchId,adapter:evidence.adapter,retrievals:[{evidence,parsed}]}));   // no owner token: cron batches have no run
  }
  if(nativeUsable>0){                                                                               // 第 6 稿 P2-1
   await settle('derived',()=>deriveAndWrite(deps,'US',batchId));
  }else errors.push({code:'no_native_outcomes'});                                                   // 第 5 稿 P2-2
 }catch(e){
  // Fatal abort (第 6 稿 P2-4): an unbindable quarantined row (IngestAbort quarantine_link_failed, native or derivation) or any crash.
  // counts already hold every completed receipt plus the aborted call's partial (四轮 P2-2). Finalize FAILED explicitly with them — batchStatusFromCounts would say 'partial' once native rows landed, leaving
  // them publication-eligible — so the batch never stays 'running' and its rows never publish; then rethrow.
  errors.push(e instanceof IngestAbort?abortError(e):{code:'sync_crashed'});
  // If finalize itself fails, retry once and log. A batch left 'running' is never publication-eligible and is swept by the next
  // run's ineligible-row semantics (latestEligible/eligibleHistory ignore it; its rows are re-fetched and re-written).
  const finalInput=batchFinalizeInput({counts,errors},deps.now(),'failed');
  try{await deps.db.finalizeBatch(batchId,finalInput,null);}
  catch{
   console.error('macro-sync: finalizeBatch failed in fatal abort; retrying once',{batchId});
   await deps.db.finalizeBatch(batchId,finalInput,null).catch(()=>console.error('macro-sync: finalizeBatch retry failed; batch left running',{batchId}));
  }
  if(!year)await recordAttempt(deps.tables,DATASETS.macro.fred,{ok:false,cadence:'daily'}).catch(()=>undefined);
  throw e;
 }
 const {status:batchStatus}=await deps.db.finalizeBatch(batchId,batchFinalizeInput({counts,errors},deps.now()),null);   // no run row: no tokens
 const nativeLanded=nativeUsable>0;
 if(!year)await recordAttempt(deps.tables,DATASETS.macro.fred,{ok:batchStatus!=='failed'&&nativeLanded,cadence:'daily'});
 // Task 11 (spec §4.4 step 4–5; 第 5 稿 P1-4/P2-2): publish US only, keyed by the batch; a failed FRED batch or a run without any
 // native outcome leaves the last active snapshot serving.
 const publish=year?{status:'skipped',region:'US',reason:'backfill'}:batchStatus==='failed'||!nativeLanded
  ?{status:'skipped' as const,region:'US' as const,reason:nativeLanded?'batch_failed':'no_native_outcomes'}
  :await publishRegion({db:deps.db,onPublished:deps.onPublished},'US',today,{publishKey:`cron:${batchId}`});
 return NextResponse.json({ok:batchStatus==='success',backfillYear:year,nextYear:year?(batchStatus==='success'?year<Number(today.slice(0,4))?year+1:null:year):undefined,date:today,batchId,status:batchStatus,publish,counts,native_counts:native,native_usable:nativeUsable,derived_counts:derivedCounts,errors:publicErrors(errors)},{status:200,headers:NO_STORE});
}

async function run(request:Request):Promise<NextResponse>{
 const secret=process.env.CRON_SECRET;
 if(!secret)return err('cron_unavailable','Cron unavailable',503);
 if(!authorizedCronRequest(request.headers.get('authorization'),secret))return err('unauthorized','Unauthorized',401);
 const flags=new URL(request.url).searchParams.getAll('preview');
 if(flags.length>1||(flags.length===1&&flags[0]!=='1'))return err('invalid_parameter:preview','preview must be 1 or absent',400);
 const isPreview=flags.length===1;
 const codeVersion=resolveCodeVersion({allowGit:false});
 if(!codeVersion&&!isPreview)return err('code_version_unavailable','VERCEL_GIT_COMMIT_SHA not set',503);
 const deps=productionMacroDeps({codeVersion:codeVersion??'preview',triggeredBy:'cron'});
 const years=new URL(request.url).searchParams.getAll('backfillYear');
 const scopes=new URL(request.url).searchParams.getAll('backfillSource');
 if(scopes.length&&(scopes.length!==1||scopes[0]!=='bls'||years.length!==1))return err('invalid_parameter:backfillSource','Expected bls and backfillYear',400);
 const current=deps.now().getUTCFullYear();
 const year=years.length?Number(years[0]):undefined;
 if(years.length>1||year!==undefined&&(!/^\d{4}$/.test(years[0])||year<2000||year>current))return err('invalid_parameter:backfillYear','Invalid year',400);
 const defs=OFFICIAL.flatMap(a=>collectableSeriesOf(a)).filter(d=>{
  if(!year)return true;
  if(scopes.length&&d.source?.adapter!=='bls')return false;
  if('firstPeriod' in d&&d.firstPeriod&&Number(d.firstPeriod.slice(0,4))>year)return false;
  if(d.id==='US_FED_TARGET_D')return year<=2008;
  if(d.id.startsWith('US_FED_TARGET_'))return year>=2008;
  if(d.id==='US_DTWEXBGS_D')return year>=2006;
  if(d.id==='US_PPI_FD_INDEX')return year>=2009;
  return true;
 });
 const signal=AbortSignal.timeout(DEADLINE_MS);
 try{
  return isPreview?await preview(deps,defs,signal,year):await sync(deps,defs,codeVersion!,signal,year);
 }catch{
  return err('sync_failed','Macro sync failed',500);   // code only: no message leaves the server
 }
}

export async function GET(request:Request){return run(request);}
export async function POST(request:Request){return run(request);}
