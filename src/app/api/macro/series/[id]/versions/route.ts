import {mayServe,viewerLevel} from '@/lib/sources/audience';
import {seriesAllowed} from '@/lib/macro/audience';
// src/app/api/macro/series/[id]/versions/route.ts
// GET every ok version of one period of one series with its provenance (spec §3.2 evidence drawer, §3.3 revision
// history). Each version carries its retrieval receipt, evidence object, locator, transform and code_version; derived
// versions also list each input with the same fields. An unreadable input is reported as missing, never dropped.
// Session first, then strict parameters; public reference data (anon RLS reads).
import {CATALOG_VERSION} from '@/lib/macro/current-catalog';
import {DISPLAY_CATALOG_VERSION} from '@/lib/macro/display-catalog';
import {isDisplayOnly,seriesById} from '@/lib/macro/series-registry';
import type {MacroDb} from '@/lib/macro/db';
import {ParamError,dateParam,errorResponse,failureResponse,macroRouteDeps,okJson,paramErrorResponse,readParams,requireSessionUser} from '@/lib/macro/route-helpers';
import type {ObservationRow} from '@/lib/macro/types';

export const dynamic='force-dynamic';
async function provenance(db:Pick<MacroDb,'retrieval'|'evidenceObject'>,r:ObservationRow){
 const ret=r.retrieval_id?await db.retrieval(r.retrieval_id):null;
 const ev=ret?await db.evidenceObject(ret.sha256):null;
 return {observation_id:r.observation_id,series_id:r.series_id,version:r.version,value_text:r.value_text,available_at:r.available_at,availability_basis:r.availability_basis,
  retrieval:ret?{retrieval_id:ret.retrieval_id,fetch_url:ret.fetch_url,fetch_host:ret.fetch_host,http_status:ret.http_status,fetched_at:ret.fetched_at,tool_versions:ret.tool_versions}:null,
  evidence:ev?{sha256:ev.sha256,adapter:ev.adapter,content_type:ev.content_type,byte_length:ev.byte_length}:null,
  locator:r.locator,transform:r.transform,derived_from:r.derived_from,code_version:r.code_version};
}
export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await requireSessionUser();if(!auth.ok)return auth.response;
 const {id}=await params;
 const def=seriesById(id);
 if(!def)return errorResponse('unknown_series','series is not in the catalog',404);
 let periodEnd:string;
 try{
  const p=readParams(new URL(req.url),['period_end'] as const);
  const v=dateParam(p,'period_end');
  if(v===undefined)throw new ParamError('period_end');
  periodEnd=v;
 }catch(e){const r=paramErrorResponse(e);if(r)return r;throw e;}
 try{
  const viewer=await viewerLevel({session:auth.session,userId:auth.user.id});
  if(viewer!=='admin'&&!seriesAllowed(def.id,viewer))
   return Response.json({error:'source_restricted'},{status:403});
  const {db}=macroRouteDeps(auth.session);
  const readId=def.aliasOf??def.id;
  const rows=(await db.versionsOf(readId,periodEnd)).sort((a,b)=>b.version-a.version);
  const inputIds=[...new Set(rows.flatMap(r=>r.derived_from??[]))];
  const inputRows=inputIds.length?await db.observationsByIds(inputIds):[];
  const inputs=new Map(await Promise.all(inputRows.map(async r=>[r.observation_id,await provenance(db,r)] as const)));
  const versions=await Promise.all(rows.map(async r=>({...await provenance(db,r),inputs:(r.derived_from??[]).map(i=>inputs.get(i)??{observation_id:i,missing:true as const})})));
  // Check actual evidence too. A series can span two adapters after cutover.
  if(viewer!=='admin'){
   const allowed=(p:Awaited<ReturnType<typeof provenance>>|undefined)=>!!p?.evidence&&mayServe(p.evidence.adapter,'macro_series',viewer);
   if(versions.some(v=>v.derived_from?!v.derived_from.every(id=>allowed(inputs.get(id))):!allowed(v)))
    return Response.json({error:'source_restricted'},{status:403});
  }
  return okJson({attribution:def.source?.attribution??null,catalogVersion:isDisplayOnly(def.id)?DISPLAY_CATALOG_VERSION:CATALOG_VERSION,series_id:def.id,read_series_id:readId,period_end:periodEnd,versions});
 }catch(e){return failureResponse(e,'macro-versions');}
}
