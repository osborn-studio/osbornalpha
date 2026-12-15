import {viewerLevel} from '@/lib/sources/audience';
import {restrictedInputs,restrictedSeries} from '@/lib/macro/audience';
// src/app/api/macro/overview/route.ts
// GET /api/macro/overview?region=US|CN|all&compact=1 (spec §8): per-region fact envelopes from the
// active snapshots. Never contains judgment fields (F4 /api/judgments serves those).
import {CATALOG_VERSION} from '@/lib/macro/current-catalog';
import {enumParam,failureResponse,flagParam,macroRouteDeps,okJson,paramErrorResponse,readParams,requireSessionUser} from '@/lib/macro/route-helpers';
import {overviewFactsStore} from '@/lib/macro/overview-data-cache';
import {overviewEnvelope} from '@/lib/macro/views';
import type {Region} from '@/lib/macro/types';

export const dynamic='force-dynamic';
// Only globally shared macro facts enter this cache, after the session gate below.
const factsCache=overviewFactsStore();
const PARAMS=['region','compact'] as const;
export async function GET(req:Request){
 const auth=await requireSessionUser();if(!auth.ok)return auth.response;
 let region:Region|'all',compact:boolean;
 try{
  const p=readParams(new URL(req.url),PARAMS);
  region=enumParam(p,'region',['US','CN','all'] as const,'all');
  compact=flagParam(p,'compact');
 }catch(e){const r=paramErrorResponse(e);if(r)return r;throw e;}
 try{
  const viewer=await viewerLevel({session:auth.session,userId:auth.user.id});
  const deps=macroRouteDeps(auth.session);
  const today=new Date().toISOString().slice(0,10);
  const regions:Region[]=region==='all'?['US','CN']:[region];
  const envs=await Promise.all(regions.map(async r=>{
   const denied=restrictedInputs(viewer,r);
   // Overview manifests only include weighted indicators. Display-only and
   // asset restrictions must not suppress unrelated public indicators.
   if(denied.some(d=>d.weight>0))return {restricted:true,indicators:denied.map(restrictedSeries)};
   return overviewEnvelope({...deps,factsCache:viewer==='admin'?factsCache:undefined},r,today,{compact});
  }));
  const response=okJson({catalogVersion:CATALOG_VERSION,regions:Object.fromEntries(regions.map((r,i)=>[r,envs[i]]))});
  // Every request must reach the session gate, including account changes in one browser.
  response.headers.set('Cache-Control','private, no-store');
  return response;
 }catch(e){return failureResponse(e,'macro-overview');}
}
