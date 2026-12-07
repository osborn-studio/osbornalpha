import {getAdminSupabase} from '../../supabase/admin';
import {supabaseTableClient} from '../../db/table-client';
import {gildataSourceFromEnv} from '../../vendor/gildata/client';
import {supabaseVendorRawStore} from '../../vendor/raw-store';
import {supabaseVendorIndustryDb} from './db';
import {byIndexCode,swUniverse,type SwLevel} from './sw2021-tree';
import {runGildataFinancials,runGildataMemberships,VENDOR_RESUME_HOURS,type VendorDeps,type VendorOptions} from './ingest';
import {fixtureDirSource} from './fixtures-dir';
import type {Mode} from './types';

export const VENDOR_JOBS=['gildata-memberships','gildata-industry-financials'] as const;
type Job=typeof VENDOR_JOBS[number];
type Env=Record<string,string|undefined>;
export const isVendorJob=(value:string):value is Job=>VENDOR_JOBS.some(job=>job===value);
export function vendorJobGate(_job:Job,env:Env,{mode,fixtures}:{mode:Mode;fixtures?:string|boolean}){
 if(mode==='apply'&&env.INDUSTRY_CN_VENDOR_ENABLED!=='1')return {code:'job_disabled',message:'Vendor apply is disabled'} as const;
 if(mode!=='plan'&&!fixtures&&!env.GILDATA_API_KEY?.trim())return {code:'gildata_unavailable',message:'Gildata unavailable'} as const;
 return null;
}
export function runVendorJob(job:Job,deps:VendorDeps,opts:VendorOptions){
 return job==='gildata-memberships'?runGildataMemberships(deps,opts):runGildataFinancials(deps,opts);
}
export function productionVendorDeps({codeVersion,mode,env,fixtures}:{codeVersion:string|null;mode:Mode;env:Env;fixtures?:string}):VendorDeps{
 const source=mode==='plan'?null:fixtures?fixtureDirSource(fixtures):gildataSourceFromEnv(env);
 const base={codeVersion,source,now:()=>new Date()};
 if(mode!=='apply')return base;
 const admin=getAdminSupabase();
 return {...base,db:supabaseVendorIndustryDb(admin),tables:supabaseTableClient(admin),raw:supabaseVendorRawStore(admin)};
}
export function parseVendorSyncArgs(argv:string[]){
 let job:Job|undefined,mode:Mode='dry-run',fixtures:string|undefined,fromYear:number|undefined,toYear:number|undefined;
 let level:SwLevel=1,page:number|undefined,resumeHours:number|undefined;
 const seen=new Set<string>(),codes:string[]=[];
 const bad=():never=>{throw Error('invalid_arguments');};
 for(let i=0;i<argv.length;i++){
  const flag=argv[i];
  if(seen.has(flag)&&flag!=='--l1'&&flag!=='--code')bad();seen.add(flag);
  if(flag==='--plan'||flag==='--apply'){
   if(mode!=='dry-run')bad();
   mode=flag==='--plan'?'plan':'apply';continue;
  }
  const value=argv[++i];if(!value||value.startsWith('--'))bad();
  switch(flag){
   case '--job':if(!isVendorJob(value))return bad();job=value;break;
   case '--fixtures':fixtures=value;break;
   case '--l1':case '--code':if(codes.includes(value))bad();codes.push(value);break;
   case '--level':if(!/^[123]$/.test(value))bad();level=Number(value) as SwLevel;break;
   case '--resume-hours':resumeHours=Number(value);if(!/^\d+$/.test(value)||resumeHours>VENDOR_RESUME_HOURS)bad();break;
   case '--page':page=Number(value);if(!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(page))bad();break;
   case '--from-year':case '--to-year':{
    const year=Number(value);if(!/^\d{4}$/.test(value)||year<2016||year>2100)bad();
    if(flag==='--from-year')fromYear=year;else toYear=year;break;
   }
   default:bad();
  }
 }
 if(!job||(job==='gildata-memberships'&&(fromYear!==undefined||toYear!==undefined))||(fromYear??2016)>(toYear??2100))return bad();
 if(level!==1&&seen.has('--l1')||codes.some(c=>byIndexCode(c)?.level!==level)||
  mode==='apply'&&codes.length>0&&codes.length!==swUniverse(level).length||
  page!==undefined&&(level===1||mode!=='dry-run')||resumeHours!==undefined&&(level===1||mode!=='apply'))bad();
 return {job,mode,level,fixtures,fromYear,toYear,page,resumeHours:level!==1&&mode==='apply'?resumeHours??VENDOR_RESUME_HOURS:undefined,codes:codes.length?codes:undefined,l1Codes:seen.has('--l1')?codes:undefined};
}
