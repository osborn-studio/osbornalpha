import {randomUUID} from 'node:crypto';
import type {TableClient} from '../../db/table-client';
import {emptyCounts,finishBatch,startBatch} from '../../dq/batches';
import {recordAttempt} from '../../dq/freshness';
import {autoCloseOnPass,quarantine} from '../../dq/quarantine';
import {budgetFor} from '../../facts/providers/shared';
import {canonicalRequest,VendorError,type VendorRequest,type VendorSource} from '../../vendor/source';
import {vendorRawPath,type VendorRawStore} from '../../vendor/raw-store';
import {swMembers,swFinancials} from '../../vendor/gildata/templates';
import {parseSwL1Members,MEMBERS_PARSER_VERSION} from '../../vendor/gildata/parse-members';
import {parseSwL1Financials,FINANCIAL_METRICS,FINANCIALS_PARSER_VERSION} from '../../vendor/gildata/parse-financials';
import {decodeGildataBody,GildataParseError} from '../../vendor/gildata/envelope';
import {canonicalJson,sha256Hex} from '../canonical-json';
import type {RunnerReceipt} from '../jobs';
import {byIndexCode,swUniverse,swMappingVersion,type SwLevel} from './sw2021-tree';
import {VendorDbError,type VendorIndustryDb} from './db';
import {vendorFreshnessName,type Retrieval,VENDOR_DATASET_KEYS,failedReceipt,type Mode,type VendorRunKind,type Membership,type Classification,type Observation,type RetrievalInput} from './types';

export const VENDOR_PAGE_CALLS=60,VENDOR_RESUME_HOURS=72,VENDOR_MAX_ABSENT_SHARE=0.2,VENDOR_MAX_BEHIND_SHARE=0.2;
export const VENDOR_MAX_WRONG_INTERFACE_SHARE=0.2;
type Industry={indexCode:string;nameZh:string;gildataCode:string};
export function vendorPlan(level:SwLevel,industries=swUniverse(level).length){
 return {industries,planned_calls:industries,page_calls:VENDOR_PAGE_CALLS,runs_needed:level===1?1:Math.ceil(industries/VENDOR_PAGE_CALLS)};
}
export interface VendorDeps{
 source:VendorSource|null;raw?:VendorRawStore;db?:VendorIndustryDb;tables?:TableClient;now:()=>Date;codeVersion:string|null;
 universe?:readonly Industry[];pageSize?:number;
}
export interface VendorOptions{mode:Mode;triggeredBy:'cron'|'script';level?:SwLevel;codes?:string[];l1Codes?:string[];page?:number;resumeHours?:number;fromYear?:number;toYear?:number;deadlineMs?:number}
class Deadline extends Error{}
function errorCode(e:unknown){
 if(e instanceof Deadline)return 'time_budget_exceeded';
 if(e instanceof VendorDbError||e instanceof VendorError)return e.code;
 if(e instanceof GildataParseError)return e.outcome+':'+e.reason;
 return 'vendor_ingest_failed';
}
function contentHash(members:Membership[],classes:Classification[],observations:Observation[],wrongInterfaceCodes:string[]){
 // Project only semantic columns. Exact decimal strings distinguish vendor precision.
 function sorted<T extends Record<string,string|number|null|undefined>>(rows:T[],keys:(keyof T)[]){
  return rows.sort((a,b)=>{
   for(const key of keys){
    const x=a[key]??'',y=b[key]??'';
    if(x!==y)return x<y?-1:1;
   }
   return 0;
  });
 }
 return sha256Hex(canonicalJson({
  memberships:sorted(members.map(({code,security_code,security_name})=>({code,security_code,security_name})),['code','security_code']),
  classifications:sorted(classes.map(({code,vendor_code,name_zh,level,parent_code})=>({code,vendor_code,name_zh,...(level>1?{level,parent_code}:{})})),['code']),
  observations:sorted(observations.map(({code,metric,duration,period_end,status,missing_reason,value_text,unit})=>
   ({code,metric,duration,period_end,status,missing_reason,value_text,unit})),['code','metric','duration','period_end']),
  ...(wrongInterfaceCodes.length?{wrong_interface_codes:[...wrongInterfaceCodes].sort()}:{})
 }));
}

async function ingest(kind:VendorRunKind,deps:VendorDeps,opts:VendorOptions):Promise<RunnerReceipt>{
 const {source,raw,db,tables,codeVersion}=deps,level=opts.level??1,paged=level!==1;
 const apply=opts.mode==='apply',financial=kind==='financials',dataset=vendorFreshnessName(kind,level);
 const retryMembers=paged&&!financial;
 const resumeHours=opts.resumeHours??VENDOR_RESUME_HOURS;
 if(opts.l1Codes&&paged||opts.page!==undefined&&(!paged||opts.mode!=='dry-run')||
  opts.resumeHours!==undefined&&(!paged||!apply||!Number.isInteger(opts.resumeHours)||resumeHours<0||resumeHours>VENDOR_RESUME_HOURS))return failedReceipt('invalid_arguments');
 const universe=deps.universe??swUniverse(level),codes=opts.codes??opts.l1Codes;
 const industries=universe.filter(r=>!codes||codes.includes(r.indexCode));
 if(opts.mode==='plan')return {batchId:null,status:'dry_run',errors:[],counts:{level,...vendorPlan(level,industries.length)}};
 if(apply&&codes&&(industries.length!==universe.length||codes.some(code=>!universe.some(r=>r.indexCode===code))))return failedReceipt('subset_apply_refused');
 const pageSize=deps.pageSize??VENDOR_PAGE_CALLS,page=opts.page??1,pages=Math.ceil(industries.length/pageSize);
 if(paged&&!apply&&(!Number.isSafeInteger(page)||page<1||page>pages))return failedReceipt('invalid_page');
 if(apply&&!codeVersion)return failedReceipt('code_version_unavailable');
 if(!source||apply&&(!raw||!db||!tables))return failedReceipt('deps_unavailable');
 const start=deps.now(),today=start.toISOString().slice(0,10),fromYear=opts.fromYear??2016,toYear=opts.toYear??start.getUTCFullYear();
 const duration=opts.deadlineMs??Number.POSITIVE_INFINITY;
 const wallBudget=budgetFor(duration);
 function remainingMs(){return Math.min(wallBudget.remainingMs(),duration-(deps.now().getTime()-start.getTime()));}
 function check(){if(remainingMs()<=0)throw new Deadline();}
 const budget={signal:wallBudget.signal,remainingMs};
 const callsBefore=source.callsMade(),counts:Record<string,number>={industries_ok:0,industries_failed:0,calls:0,bytes:0,
  ...(financial?{periods:0,observations_ok:0,observations_missing:0,quarters_absent:0}:{members:0})};
 if(paged)Object.assign(counts,{industries_absent:0},apply?{covered_before:0,fetched:0,reused:0,pending:industries.length,complete:0}:{page,pages});
 if(retryMembers)counts.industries_wrong_interface=0;
 if(!apply&&!paged&&db)counts.would_change=0;
 const receipt:RunnerReceipt={batchId:null,status:'dry_run',counts,errors:[]};
 const members:Membership[]=[],classes:Classification[]=[],observations:Observation[]=[],fetchTimes:string[]=[];
 let runId:string|null=null,periods:string[]=[];
 const templateId=`sw_l${level}_${financial?'financials':'members'}`,templateVersion=1;
 const requestFor=({nameZh}:Industry,version:1|2=1)=>financial?swFinancials(level,{nameZh,fromYear,toYear}):swMembers(level,{nameZh},version);
 const absent=new Set<string>(),wrongInterface=new Set<string>(),grids=new Set<string>(),latestCounts=new Map<string,number>();
 function parse(bytes:Uint8Array,{indexCode:code,nameZh,gildataCode}:Industry,retrieval_id:string,fetchedAt:string){
  if(financial){
   const parsed=parseSwL1Financials(bytes,{nameZh,gildataCode,fromYear,toYear,today:paged?new Date(fetchedAt).toISOString().slice(0,10):today,allowAbsentQuarters:paged});
   periods=parsed.periods;counts.periods+=periods.length;counts.quarters_absent+=parsed.quartersAbsent??0;
   if(paged){
    grids.add(canonicalJson(periods));
    const latest=parsed.latestPeriod;
    if(latest)latestCounts.set(latest,(latestCounts.get(latest)??0)+1);
   }
   const c=parsed.classification;
   classes.push({code,vendor_code:c.gildataCode,name_zh:c.nameZh,scheme_label:c.schemeLabel,level,parent_code:byIndexCode(code)!.parentCode,retrieval_id});
   for(const o of parsed.observations){
    counts['observations_'+o.status]++;
    observations.push({code,retrieval_id,metric:o.metric,duration:o.duration,period_start:o.periodStart,period_end:o.periodEnd,
     status:o.status,missing_reason:o.missingReason,value_text:o.valueText,unit:o.unit,locator:o.locator,vendor_as_of:null});
   }
   return parsed;
  }
  const parsed=parseSwL1Members(bytes,{nameZh,level});
  for(const m of parsed.members)members.push({code,security_code:m.securityCode,security_name:m.securityName,locator:m.locator,retrieval_id});
  counts.members+=parsed.members.length;
  return parsed;
 }
 const parserVersion=financial?FINANCIALS_PARSER_VERSION:MEMBERS_PARSER_VERSION;
 const isWrongInterface=(r:Retrieval)=>r.outcome==='request_mismatch'&&r.outcome_reason==='unexpected_api_name';
 const reusable=(r:Retrieval)=>r.outcome==='ok'||r.outcome==='request_mismatch'&&
  (r.outcome_reason==='empty_response'||retryMembers&&isWrongInterface(r));
 function markAnswered(code:string,r:Retrieval){
  if(r.outcome_reason==='empty_response'){absent.add(code);counts.industries_absent++;}
  if(isWrongInterface(r)){wrongInterface.add(code);counts.industries_wrong_interface++;}
  if(paged&&apply)counts.pending--;
 }
 async function fetchAnswer(industry:Industry,request:VendorRequest){
  const code=industry.indexCode;
  const res=await source!.fetch(request,budget),retrieval_id=randomUUID(),content_type='application/json';
  if(paged&&apply)counts.fetched++;
  counts.bytes+=res.bytes.length;fetchTimes.push(res.fetchedAt);
  const evidence:RetrievalInput={retrieval_id,vendor:res.vendor,product:res.product,interface:request.tool,query_template_id:request.templateId,
   query_template_version:request.templateVersion,request_canonical:canonicalRequest(request),sha256:res.sha256,canonical_sha256:null,api_names_returned:[],
   object_path:vendorRawPath(res.vendor,res.sha256),content_type,byte_length:res.bytes.length,http_status:res.httpStatus,
   fetched_at:res.fetchedAt,vendor_as_of:null,batch_id:receipt.batchId,attempt:res.attempt,outcome:'ok',outcome_reason:null};
  if(apply)await raw!.put({vendor:res.vendor,sha256:res.sha256,bytes:res.bytes,contentType:content_type});
  try{
   const parsed=parse(res.bytes,industry,retrieval_id,res.fetchedAt);
   evidence.canonical_sha256=parsed.canonicalSha256;evidence.api_names_returned=parsed.apiNames;
  }catch(e){
   if(!(e instanceof GildataParseError))throw e;
   evidence.outcome=e.outcome;evidence.outcome_reason=e.reason;
   const answered=paged&&reusable(evidence);
   if(apply){
    // A scope or schema rejection can still carry a decodable envelope.
    try{
     const decoded=decodeGildataBody(res.bytes);
     evidence.canonical_sha256=decoded.canonicalSha256;
     evidence.api_names_returned=[...new Set(decoded.blocks.map(b=>b.apiName))];
    }catch{/* Undecodable evidence retains its exact-byte hash. */}
    await db!.recordRetrieval(evidence);
    if(!answered)await quarantine(tables!,{dataset,table:'vendor_retrievals',naturalKey:retrieval_id,reasonCode:e.reason,batchId:receipt.batchId!,
     payload:{retrieval_id,sha256:res.sha256,outcome:e.outcome,reason:e.reason,index_code:code}});
   }
   if(answered)return evidence;
   throw e;
  }
  if(apply){
   await db!.recordRetrieval(evidence);
   await autoCloseOnPass(tables!,dataset,retrieval_id);
  }
  counts.industries_ok++;return evidence;
 }
 async function replayArchived(industry:Industry,r:Retrieval){
  fetchTimes.push(r.fetched_at);
  if(r.outcome!=='ok')return;
  try{
   parse(await raw!.get(r.vendor,r.sha256),industry,r.retrieval_id,r.fetched_at);
   counts.industries_ok++;
  }catch{
   counts.industries_failed++;receipt.errors.push({code:'stored_response_rejected',key:industry.indexCode});
  }
 }
 try{
  if(apply)receipt.batchId=(await startBatch(tables!,{producer:'industry-vendor-gildata',dataset,codeVersion:codeVersion!,triggeredBy:opts.triggeredBy})).batchId;
  const covered=new Map<string,Retrieval>(),archive=new Map<string,Retrieval>();
  const archivedFor=(i:Industry,version:1|2=1)=>archive.get(canonicalJson(canonicalRequest(requestFor(i,version))));
  if(paged&&apply&&resumeHours>0){
   const since=new Date(start.getTime()-resumeHours*3600000).toISOString();
   const versions=retryMembers?[templateVersion,2]:[templateVersion];
   for(const version of versions){
    for(const r of await db!.retrievalsForTemplate({templateId,templateVersion:version,since})){
     if(r.vendor!==source.vendor||r.product!==source.product||!reusable(r))continue;
     // Canonical request includes the template ID, version and args, not the response hash.
     const key=canonicalJson(r.request_canonical);
     if(!archive.has(key))archive.set(key,r);
    }
   }
   for(const i of industries){
    const primary=archivedFor(i);
    const answer=primary&&isWrongInterface(primary)?archivedFor(i,2):primary;
    if(!answer)continue;
    covered.set(i.indexCode,answer);markAnswered(i.indexCode,answer);
   }
   counts.covered_before=counts.reused=covered.size;
  }
  const uncovered=industries.filter(i=>!covered.has(i.indexCode));
  const work=!paged?industries:apply?uncovered.slice(0,pageSize):industries.slice((page-1)*pageSize,page*pageSize);
  for(const industry of work){
   check();
   const code=industry.indexCode;
   try{
    const primary=archive.size?archivedFor(industry):undefined;
    if(primary)fetchTimes.push(primary.fetched_at);
    let answer=primary??await fetchAnswer(industry,requestFor(industry));
    if(retryMembers&&isWrongInterface(answer)){
     check();
     const fallback=archive.size?archivedFor(industry,2):undefined;
     if(fallback){await replayArchived(industry,fallback);answer=fallback;}
     else answer=await fetchAnswer(industry,requestFor(industry,2));
    }
    markAnswered(code,answer);
   }catch(e){
    counts.industries_failed++;
    const token=remainingMs()<=0?'time_budget_exceeded':errorCode(e);
    receipt.errors.push({code:token,key:code});
    if(token==='vendor_auth_failed'||token==='vendor_call_budget_exceeded'||token==='time_budget_exceeded'||token.startsWith('budget_'))break;
   }
  }
  const partial=paged&&apply&&counts.pending>0;
  if(partial&&!receipt.errors.length)check();
  if(paged&&apply&&!partial&&!receipt.errors.length){
   if(absent.size===industries.length||absent.size/industries.length>VENDOR_MAX_ABSENT_SHARE)receipt.errors.push({code:'too_many_absent'});
   if(retryMembers&&wrongInterface.size/industries.length>VENDOR_MAX_WRONG_INTERFACE_SHARE)receipt.errors.push({code:'too_many_wrong_interface'});
   if(!receipt.errors.length)for(const industry of industries){
    check();
    const r=covered.get(industry.indexCode);
    if(!r)continue;
    const primary=archivedFor(industry);
    if(primary&&primary!==r)fetchTimes.push(primary.fetched_at);
    await replayArchived(industry,r);
   }
   let tooManyBehind=false;
   if(financial&&!receipt.errors.length){
    const reference=[...latestCounts].sort(([a,x],[b,y])=>y-x||b.localeCompare(a))[0]?.[0];
    let behind=0;
    if(reference)for(const [latest,count] of latestCounts)if(latest<reference)behind+=count;
    counts.industries_behind=behind;
    tooManyBehind=behind/(industries.length-absent.size)>VENDOR_MAX_BEHIND_SHARE;
   }
   if(grids.size>1||tooManyBehind)receipt.errors.push({code:'period_grid_mismatch'});
  }
  if(!partial&&!receipt.errors.length){
   check();
   if(db&&(apply||!paged)){
    const allCodes=industries.map(r=>r.indexCode),wrongInterfaceCodes=allCodes.filter(code=>wrongInterface.has(code));
    const hash=contentHash(members,classes,observations,wrongInterfaceCodes),active=await db.activeRun(kind,level);
    const same=active?.content_hash===hash&&active.parser_version===parserVersion&&active.mapping_version===swMappingVersion(level);
    check();
    if(!apply)counts.would_change=Number(!same);
    else if(same)counts.unchanged=1;
    else{
     fetchTimes.sort((a,b)=>Date.parse(a)-Date.parse(b));
     const run=await db.createRun({kind,vendor:source.vendor,product:source.product,scheme:'sw2021',version:'2021',level,
      dataset_key:financial?VENDOR_DATASET_KEYS[0]:'scheme:sw2021:2021',expected_grid:{codes:allCodes.filter(code=>!absent.has(code)&&!wrongInterface.has(code)),
       ...(absent.size?{absent_codes:allCodes.filter(code=>absent.has(code))}:{}),
       ...(wrongInterfaceCodes.length?{wrong_interface_codes:wrongInterfaceCodes}:{}),
       ...(financial?{period_ends:periods,metrics:FINANCIAL_METRICS.map(({metric,duration})=>({metric,duration}))}:{})},
      content_hash:hash,parser_version:parserVersion,mapping_version:swMappingVersion(level),query_template_id:templateId,
      query_template_version:templateVersion,code_version:codeVersion!,coverage_summary:{industries:counts.industries_ok,...(paged?{absent:absent.size,reused:covered.size}:{})},
      fetched_from:fetchTimes[0],fetched_to:fetchTimes[fetchTimes.length-1],batch_id:receipt.batchId});
     runId=run.run_id;
     async function stage<T>(rows:T[],write:(id:string,chunk:T[])=>Promise<void>){
      for(let i=0;i<rows.length;i+=500){check();await write(run.run_id,rows.slice(i,i+500));}
     }
     await stage(classes,db.stageClassifications);await stage(members,db.stageMemberships);await stage(observations,db.stageObservations);
     check();await db.activateRun(runId);runId=null;
    }
   }
   if(paged&&apply)counts.complete=1;
  }
 }catch(e){
  const code=errorCode(e);receipt.errors.push({code});
  if(runId){
   const failureCode=code.replace(/[^a-z_]/g,'_').slice(0,64)||'vendor_ingest_failed';
   try{await db!.failRun(runId,failureCode);}catch(failure){receipt.errors.push({code:errorCode(failure)});}
  }
 }
 counts.calls=source.callsMade()-callsBefore;
 receipt.status=receipt.errors.length?'failed':apply?'success':'dry_run';
 if(apply&&receipt.batchId){
  const ok=receipt.status==='success',batchCounts=emptyCounts();
  batchCounts.fetched=paged?counts.fetched:counts.industries_ok+counts.industries_failed;
  if(!ok)batchCounts.failed=Math.max(1,counts.industries_failed);
  else if(paged)batchCounts.inserted=counts.fetched; // Each newly archived retrieval, including an unusable answer.
  else if(counts.unchanged)batchCounts.duplicates=counts.industries_ok;
  else batchCounts.inserted=counts.industries_ok;
  try{await finishBatch(tables!,receipt.batchId,{counts:batchCounts,errors:receipt.errors},deps.now());}
  catch{receipt.errors.push({code:'batch_finish_failed'});receipt.status='failed';}
  if(paged&&!counts.complete&&receipt.status==='success')return receipt;
  try{await recordAttempt(tables!,dataset,{ok:receipt.status==='success',cadence:'weekly',now:deps.now()});}
  catch{receipt.errors.push({code:'freshness_failed'});receipt.status='failed';}
 }
 return receipt;
}
export const runGildataMemberships=(deps:VendorDeps,opts:VendorOptions)=>ingest('memberships',deps,opts);
export const runGildataFinancials=(deps:VendorDeps,opts:VendorOptions)=>ingest('financials',deps,opts);
