import type {TableClient} from '../../db/table-client';
import {freshnessOf,type FreshnessStatus} from '../../dq/freshness';
import {FINANCIAL_METRICS} from '../../vendor/gildata/parse-financials';
import {decCmp} from '../decimal';
import {vendorAccess} from './access';
import type {VendorIndustryDb} from './db';
import {deriveYoy,YOY_FORMULA_ID,type MissingReason} from './derive';
import {ancestorsOf,byIndexCode,childrenOf,swUniverse,type SwLevel} from './sw2021-tree';
import {swNameEn} from './sw2021-names-en';
import {vendorFreshnessName,type Run,type Observation,type Membership} from './types';
export type {MissingReason} from './derive';

export type VendorPageDeps={db:VendorIndustryDb;tables:TableClient;isSignedIn:()=>Promise<boolean>;isAdmin:()=>Promise<boolean>;now:Date};
type StoredMetric=typeof FINANCIAL_METRICS[number]['metric'];
export type DetailMetric=StoredMetric|'revenue_yoy';
export type ListMetric='revenue_yoy'|'net_income_parent_yoy'|'gross_margin'|'roe_avg';
export type Basis='annual'|'quarter';
export type VendorSource={vendor:string;product:string;interface:string;retrievalId:string;sha256:string;
 template:{id:string;version:number};apiNames:string[];fetchedAt:string;locator:{block:number;row:number;column?:string}|null};
export type RunHeader={licence:'public'|'internal';runId:string;kind:Run['kind'];generation:number;gridSize:{codes:number;periods:number};activatedAt:string|null;fetchedFrom:string;fetchedTo:string;
 parserVersion:string;mappingVersion:string;codeVersion:string;contentHash:string;datasetKey:string;origin:'vendor_reported';historyClass:'reconstruction'};
export type VendorCell={code:string;metric:string;duration:Observation['duration'];periodEnd:string;unit:'cny_10k'|'pct'|'count';
 status:'ok'|'missing';valueText:string|null;missingReason:MissingReason|null;source:VendorSource|null;
 derived:null|{formula:typeof YOY_FORMULA_ID;inputs:[VendorCell,VendorCell|null];memberSetChanged:boolean|null;memberCounts:{previous:string|null;current:string|null}}};
type Industry=NonNullable<ReturnType<typeof byIndexCode>>;
type NamedIndustry={code:string;nameZh:string;nameEn:string};
type Ancestor=NamedIndustry&{level:SwLevel};
type Children={level:2|3;loaded:boolean;header:RunHeader|null;nodes:(NamedIndustry&{members:VendorCell|null})[]};
export type VendorNode={parent:NamedIndustry|null;level:SwLevel;parentCode:string|null;inRun:boolean;code:string;nameZh:string;nameEn:string;vendorCode:string;members:VendorCell|null};
export type ConstituentRow={securityCode:string;securityName:string;source:VendorSource};
export type VendorFreshness=Record<Run['kind'],{status:FreshnessStatus;lastOkAt:string|null}>;
type Active={state:'ok';header:RunHeader;freshness:VendorFreshness};
type Inactive={state:'withheld'}|{state:'empty';licence:RunHeader['licence']};
type UnknownIndustry={state:'unknown_industry'};
export type CnListView=Inactive|(Active&{level:SwLevel;sector:string|null;sectors:NamedIndustry[];total:number;page:number;pageSize:number;absent:number;nodes:VendorNode[];periodEnds:string[];cells:VendorCell[]});
export type CnDetailView=Inactive|UnknownIndustry|(Active&{ancestors:Ancestor[];children:Children|null;node:VendorNode;latest:VendorCell[];series:VendorCell[];
 constituents:{header:RunHeader;total:number;preview:ConstituentRow[]}|null});
export type CnConstituentsView=Inactive|UnknownIndustry|(Active&{ancestors:Ancestor[];node:VendorNode;total:number;page:number;pageSize:number;rows:ConstituentRow[]});

export async function vendorPageLicence(deps:VendorPageDeps){
 const access=await vendorAccess({isSignedIn:deps.isSignedIn,isAdmin:deps.isAdmin,licenceStatus:async dataset_key=>{
  const [row]=await deps.tables.select('industry_dataset_licenses',{dataset_key});
  return typeof row?.status==='string'?row.status:null;
 }});
 return access==='preview'?'internal':access;
}
function header(r:Run,licence:RunHeader['licence']):RunHeader{
 return {licence,runId:r.run_id,kind:r.kind,generation:r.generation,gridSize:{codes:r.expected_grid.codes.length,periods:r.expected_grid.period_ends?.length??0},activatedAt:r.activated_at,fetchedFrom:r.fetched_from,fetchedTo:r.fetched_to,
  parserVersion:r.parser_version,mappingVersion:r.mapping_version,codeVersion:r.code_version,contentHash:r.content_hash,
  datasetKey:r.dataset_key,origin:'vendor_reported',historyClass:'reconstruction'};
}
async function freshness({tables,now}:VendorPageDeps,level:SwLevel):Promise<VendorFreshness>{
 async function stamp(kind:Run['kind']){
  const [row]=await freshnessOf(tables,now,vendorFreshnessName(kind,level));
  return {status:row?.status??'missing',lastOkAt:typeof row?.last_ok_at==='string'?row.last_ok_at:null};
 }
 const [financials,memberships]=await Promise.all([stamp('financials'),stamp('memberships')]);
 return {financials,memberships};
}
function ends(run:Run,basis:Basis){
 return (run.expected_grid.period_ends??[]).filter(p=>basis==='annual'?p.endsWith('-12-31'):/-(03-31|06-30|09-30|12-31)$/.test(p)).sort();
}
function positive(n:number|undefined,fallback:number,max=Number.MAX_SAFE_INTEGER){
 return n!==undefined&&Number.isSafeInteger(n)&&n>0?Math.min(n,max):fallback;
}
const prior=(end:string)=>String(Number(end.slice(0,4))-1)+end.slice(4);

async function sources(db:VendorIndustryDb,rows:(Observation|Membership)[]){
 const ids=new Set(rows.flatMap(r=>r.retrieval_id?[r.retrieval_id]:[]));
 const map=new Map((await db.retrievalsByIds([...ids])).map(r=>[r.retrieval_id,r]));
 return (row:Observation|Membership):VendorSource=>{
  const r=map.get(row.retrieval_id??'');
  if(!r)throw Error('retrieval_unavailable');
  return {vendor:r.vendor,product:r.product,interface:r.interface,retrievalId:r.retrieval_id,sha256:r.sha256,
   template:{id:r.query_template_id,version:r.query_template_version},apiNames:r.api_names_returned,fetchedAt:r.fetched_at,locator:row.locator};
 };
}
type SourceOf=Awaited<ReturnType<typeof sources>>;
function cells(rows:Observation[],sourceOf:SourceOf,run:Run){
 const periods=new Set(run.expected_grid.period_ends);
 const key=(code:string,metric:string,end:string,duration:string)=>[code,metric,end,duration].join('/');
 const grid=new Map(rows.map(r=>[key(r.code,r.metric,r.period_end,r.duration),r]));
 function stored(code:string,metric:StoredMetric,periodEnd:string):VendorCell{
  const {duration,unit}=FINANCIAL_METRICS.find(m=>m.metric===metric)!;
  const r=grid.get(key(code,metric,periodEnd,duration)),ok=r?.status==='ok';
  return {code,metric,duration,unit,periodEnd,status:ok?'ok':'missing',valueText:ok?r.value_text:null,
   missingReason:!r?'not_in_run':ok?null:'vendor_not_provided',source:r&&(ok||r.retrieval_id)?sourceOf(r):null,derived:null};
 }
 return (code:string,metric:DetailMetric,end:string):VendorCell=>{
  if(metric!=='revenue_yoy')return stored(code,metric,end);
  const previous=prior(end),cur=stored(code,'revenue_cum',end);
  const base=periods.has(previous)?stored(code,'revenue_cum',previous):null;
  const a=stored(code,'member_count',end),b=stored(code,'member_count',previous);
  const result=deriveYoy(cur,base);
  return {code,metric,periodEnd:end,duration:'YTD',unit:'pct',source:null,status:result.status,
   valueText:result.status==='ok'?result.valueText:null,missingReason:result.status==='missing'?result.reason:null,
   derived:{formula:YOY_FORMULA_ID,inputs:[cur,base],memberCounts:{previous:b.valueText,current:a.valueText},memberSetChanged:a.valueText!==null&&b.valueText!==null?decCmp(a.valueText,b.valueText)!==0:null}};
 };
}
function named({indexCode:code,nameZh}:Industry):NamedIndustry{
 return {code,nameZh,nameEn:swNameEn(code)};
}
function ancestors(code:string){
 return ancestorsOf(code).map(i=>({...named(i),level:i.level}));
}
function node(industry:Industry,inRun:boolean,members:VendorCell|null):VendorNode{
 const {gildataCode:vendorCode,level,parentCode}=industry;
 return {...named(industry),vendorCode,level,parentCode,parent:parentCode?named(byIndexCode(parentCode)!):null,inRun,members};
}
function memberRows(rows:Membership[],sourceOf:SourceOf):ConstituentRow[]{
 return rows.map(r=>({securityCode:r.security_code,securityName:r.security_name,source:sourceOf(r)}));
}
function sortedMembers(db:VendorIndustryDb,run:Run,code:string){
 return db.membershipsOfRun(run.run_id,code).then(rows=>rows.sort((a,b)=>a.security_code.localeCompare(b.security_code)));
}

/** The classification universe used by the list for a published vendor level. */
export async function cnListClassification(db: Pick<VendorIndustryDb, 'activeRun'>, level: SwLevel) {
 const run=await db.activeRun('financials',level);
 return run?{run,universe:swUniverse(run.level)}:null;
}

export async function cnListView(deps:VendorPageDeps,q:{level?:SwLevel;sector?:string;page?:number;metric:ListMetric;basis:Basis;periods?:number}):Promise<CnListView>{
 const licence=await vendorPageLicence(deps);
 if(licence==='withheld')return {state:'withheld'};
 const {db}=deps,classification=await cnListClassification(db,q.level??1);
 if(!classification)return {state:'empty',licence};
 const {run,universe}=classification;
 const periodEnds=ends(run,q.basis).slice(-positive(q.periods,10,12)),latest=ends(run,'quarter').at(-1);
 const dates=new Set(periodEnds),derived=q.metric==='revenue_yoy';
 if(derived)for(const end of periodEnds)dates.add(prior(end));
 if(latest)dates.add(latest);
 const level=run.level,sectors=swUniverse(1).map(named);
 const sector=level===1?null:sectors.find(s=>s.code===q.sector)?.code??null;
 const filtered=sector?universe.filter(i=>ancestorsOf(i.indexCode)[0]?.indexCode===sector):universe;
 const total=filtered.length,pageSize=level===1?universe.length:50;
 const page=positive(q.page,1,Math.max(1,Math.ceil(total/pageSize)));
 const industries=filtered.slice((page-1)*pageSize,page*pageSize);
 const present=new Set(run.expected_grid.codes);
 const wanted=new Set(industries.filter(i=>present.has(i.indexCode)).map(i=>i.indexCode));
 const [rows,registry]=await Promise.all([
  wanted.size?db.observationsGrid(run.run_id,{metrics:[derived?'revenue_cum':q.metric,'member_count'],periodEnds:[...dates]}):[],freshness(deps,level)]);
 const included=rows.filter(r=>wanted.has(r.code));
 const cell=cells(included,await sources(db,included),run);
 const nodes=industries.map(i=>node(i,present.has(i.indexCode),latest?cell(i.indexCode,'member_count',latest):null));
 return {state:'ok',header:header(run,licence),freshness:registry,nodes,periodEnds,level,sector,sectors,total,page,pageSize,
  absent:universe.filter(i=>!present.has(i.indexCode)).length,
  cells:nodes.flatMap(n=>periodEnds.map(end=>cell(n.code,q.metric,end)))};
}
async function subIndustries(db:VendorIndustryDb,industry:Industry,licence:RunHeader['licence']):Promise<Children|null>{
 if(industry.level===3)return null;
 const level=industry.level===1?2:3,children=childrenOf(industry.indexCode);
 const run=await db.activeRun('financials',level);
 const latest=run&&ends(run,'quarter').at(-1);
 const grid=run&&latest?await db.observationsGrid(run.run_id,{metrics:['member_count'],periodEnds:[latest]}):[];
 const codes=new Set(children.map(i=>i.indexCode));
 const rows=grid.filter(r=>codes.has(r.code));
 const cell=run&&latest?cells(rows,await sources(db,rows),run):null;
 return {level,loaded:!!run,header:run?header(run,licence):null,
  nodes:children.map(i=>({...named(i),members:cell&&latest?cell(i.indexCode,'member_count',latest):null}))};
}
const latestMetrics=['revenue_cum','revenue_yoy','net_income_parent_cum','net_income_parent_yoy','gross_margin','roe_avg'] as const;
export async function cnDetailView(deps:VendorPageDeps,q:{code:string;metric:DetailMetric;basis:Basis;window:'5y'|'10y'|'all'}):Promise<CnDetailView>{
 const licence=await vendorPageLicence(deps);
 if(licence==='withheld')return {state:'withheld'};
 const industry=byIndexCode(q.code);
 if(!industry)return {state:'unknown_industry'};
 const {db}=deps,run=await db.activeRun('financials',industry.level);
 if(!run)return {state:'empty',licence};
 const inRun=run.expected_grid.codes.includes(q.code);
 const [rows,memberships,children,registry]=await Promise.all([inRun?db.observationsOfRun(run.run_id,{code:q.code}):[],
  db.activeRun('memberships',industry.level),subIndustries(db,industry,licence),freshness(deps,industry.level)]);
 const members=memberships?await sortedMembers(db,memberships,q.code):[],preview=members.slice(0,5);
 const sourceOf=await sources(db,[...rows,...preview]),cell=cells(rows,sourceOf,run);
 const annual=ends(run,'annual').at(-1),last=ends(run,'quarter').at(-1);
 const count=last?cell(q.code,'member_count',last):null;
 const dates=ends(run,q.basis),end=dates.at(-1);
 const cutoff=end&&q.window!=='all'?String(Number(end.slice(0,4))-(q.window==='5y'?5:10))+end.slice(4):'';
 return {state:'ok',header:header(run,licence),freshness:registry,ancestors:ancestors(q.code),children,
  node:node(industry,inRun,count),latest:[...(annual?latestMetrics.map(m=>cell(q.code,m,annual)):[]),...(count?[count]:[])],
  series:dates.filter(d=>d>cutoff).map(d=>cell(q.code,q.metric,d)),
  constituents:memberships?{header:header(memberships,licence),total:members.length,preview:memberRows(preview,sourceOf)}:null};
}
export async function cnConstituentsView(deps:VendorPageDeps,q:{code:string;page?:number;pageSize?:number}):Promise<CnConstituentsView>{
 const licence=await vendorPageLicence(deps);
 if(licence==='withheld')return {state:'withheld'};
 const industry=byIndexCode(q.code);
 if(!industry)return {state:'unknown_industry'};
 const {db}=deps,run=await db.activeRun('memberships',industry.level);
 if(!run)return {state:'empty',licence};
 const [members,financials]=await Promise.all([sortedMembers(db,run,q.code),db.activeRun('financials',industry.level)]);
 const last=financials&&ends(financials,'quarter').at(-1);
 const counts=financials&&last?await db.observationsOfRun(financials.run_id,{code:q.code,metric:'member_count',from:last,to:last}):[];
 const pageSize=positive(q.pageSize,50,200),lastPage=Math.max(1,Math.ceil(members.length/pageSize));
 const page=positive(q.page,1,lastPage),offset=(page-1)*pageSize;
 const slice=members.slice(offset,offset+pageSize),sourceOf=await sources(db,[...counts,...slice]);
 return {state:'ok',header:header(run,licence),freshness:await freshness(deps,run.level),ancestors:ancestors(q.code),total:members.length,page,pageSize,
  node:node(industry,run.expected_grid.codes.includes(q.code),financials&&last&&counts.length?cells(counts,sourceOf,financials)(q.code,'member_count',last):null),
  rows:memberRows(slice,sourceOf)};
}
