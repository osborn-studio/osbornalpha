const audienceViewer=vi.hoisted(()=>vi.fn(async()=> 'admin'));
vi.mock('@/lib/sources/audience',async original=>({...await original<typeof import('@/lib/sources/audience')>(),viewerLevel:audienceViewer}));
// src/app/api/industries/route.test.ts
import {beforeEach,describe,expect,it,vi} from 'vitest';

const mocks=vi.hoisted(()=>({deps:vi.fn()}));
vi.mock('@/lib/industry/public-deps',()=>({publicReadDeps:mocks.deps}));
vi.mock('@/lib/industry/memberships',()=>({isMemberAt:()=>true}));
vi.mock('@/lib/industry/replay',()=>({replayFromManifest:(m:{cells:unknown[]})=>({cells:m.cells})}));

import {RUN_ID,cellRow,classRow,missingCell,readDepsOf,runRow,stubIndustryDb} from '@/lib/industry/fixture-rows';
import {GET} from './route';

const get=(qs:string)=>GET(new Request(`https://alpha.example/api/industries?${qs}`));
const TREE=[classRow(),classRow({code:'801080.SI',name_zh:'电子'})];

describe('GET /api/industries',()=>{
 beforeEach(()=>{
  vi.clearAllMocks();
  mocks.deps.mockImplementation((now:Date)=>readDepsOf(stubIndustryDb({tree:TREE,runs:[runRow()],cells:[cellRow(),missingCell({code:'801080.SI'})],freshness:[{dataset:'industry.agg.sw2021',status:'fresh',last_ok_at:now.toISOString()}]}),{now}));
 });
 it.each(['anon','signed_in'])('denies SW even with a public dataset for %s',async viewer=>{
  audienceViewer.mockResolvedValueOnce(viewer);
  expect((await get('scheme=sw2021')).status).toBe(403);
 });
 it('returns the run header at the top level, cells with missing reasons, and a private response',async()=>{
  const res=await get('scheme=sw2021&metric=gross_margin&periods=10');
  expect(res.status).toBe(200);
  const body=await res.json();
  expect(body).toMatchObject({methodVersion:'industry-agg/1.0',runId:RUN_ID,factsAsOf:'2026-11-03',historyClass:'reconstruction',freshness:'fresh',state:'ok',kind:'aggregate',scheme:'sw2021',version:'2021',level:1,metric:'gross_margin',duration:'12M'});
  expect(body.cells.map((c:{code:string;status:string;missingReason:string|null;value:string|null})=>[c.code,c.status,c.missingReason,c.value])).toEqual([['801120.SI','ok',null,'0.478'],['801080.SI','missing','financial_excluded',null]]);
  expect(body.valuation).toEqual({state:'not_enabled'});
  expect(res.headers.get('cache-control')).toBe('private, no-store');
 });
 it('defaults an omitted scheme to SIC with its version, level, metric and duration',async()=>{
  mocks.deps.mockImplementation((now:Date)=>readDepsOf(stubIndustryDb({tree:[classRow({scheme:'sic',version:'sec-current',code:'3674'})],runs:[runRow({scheme:'sic',version:'sec-current'})]}),{now}));
  const res=await get('');
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({scheme:'sic',version:'sec-current',level:1,metric:'revenue_sum',duration:'12M'});
 });
 it.each([['sw2021','tushare:sw2021:2021'],['sic','scheme:sic:sec-current']])('403 names the %s read key when only the vendor scheme row is public',async(scheme,key)=>{
  mocks.deps.mockImplementation((now:Date)=>readDepsOf(stubIndustryDb({public:new Set(['scheme:sw2021:2021']),tree:TREE}),{now}));
  const res=await get('scheme='+scheme);
  expect(res.status).toBe(403);
  expect((await res.json()).error).toEqual({code:'unlicensed',message:`dataset ${key} is not public`});
  expect(res.headers.get('cache-control')).toBe('no-store');
 });
 it('empty (no active run) is 200 with runId null and no-store',async()=>{
  mocks.deps.mockImplementation((now:Date)=>readDepsOf(stubIndustryDb({tree:TREE}),{now}));
  const res=await get('scheme=sw2021');
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({state:'empty',runId:null,methodVersion:null});
  expect(res.headers.get('cache-control')).toBe('no-store');
 });
 it('validates parameters (400 invalid_parameter:<name>, no-store, deps untouched)',async()=>{
  const bad=async(qs:string,code:string)=>{const res=await get(qs);expect(res.status,qs).toBe(400);expect((await res.json()).error.code).toBe(code);expect(res.headers.get('cache-control')).toBe('no-store');};
  await bad('scheme=gics','invalid_parameter:scheme');
  await bad('version=2014','invalid_parameter:version');
  await bad('level=4','invalid_parameter:level');
  await bad('metric=pe','invalid_parameter:metric');
  await bad('metric=gross_margin&duration=3M','invalid_parameter:duration');
  await bad('periods=45','invalid_parameter:periods');
  await bad('metric=roe&metric=roe','invalid_parameter:metric');
  await bad('scheme=sic&level=2','invalid_parameter:level');
  expect(mocks.deps).not.toHaveBeenCalled();
 });
 it('SIC answers the navigation list',async()=>{
  mocks.deps.mockImplementation((now:Date)=>readDepsOf(stubIndustryDb({tree:[classRow({scheme:'sic',version:'sec-current',code:'3674',name_zh:null,name_en:'Semiconductors'})]}),{now,memberCounts:async()=>new Map([['3674',62]])}));
  const body=await (await get('scheme=sic')).json();
  expect(body).toMatchObject({state:'ok',kind:'navigation',runId:null,nodes:[{code:'3674',members:62}]});
 });
 it('500 internal without leaking the error',async()=>{
  mocks.deps.mockImplementation(()=>{throw new Error('NEXT_PUBLIC_SUPABASE_URL secret detail');});
  const spy=vi.spyOn(console,'error').mockImplementation(()=>{});
  const res=await get('');
  expect(res.status).toBe(500);
  expect(JSON.stringify(await res.json())).not.toContain('secret');
  expect(res.headers.get('cache-control')).toBe('no-store');
  spy.mockRestore();
 });
});

it('validates SIC catalogue separately and retains raw ok values below display thresholds',async()=>{
 const run=runRow({scheme:'sic',version:'sec-current',method_version:'industry-agg-us/1.0',expected_grid:{codes:['3674'],period_ends:['2025-12-31'],metrics:['net_margin'],membership_on:'2026-11-03',cell_rule:'fiscal_year_bucket/1'}});
 mocks.deps.mockImplementation((now:Date)=>readDepsOf(stubIndustryDb({tree:[classRow({scheme:'sic',version:'sec-current',code:'3674'})],runs:[run],cells:[cellRow({code:'3674',metric:'net_margin',n_members:2,n_with_data:2,n_unresolved:0})]}),{now}));
 const res=await get('scheme=sic&metric=net_margin');expect(res.status).toBe(200);
 expect(await res.json()).toMatchObject({kind:'aggregate',metric:'net_margin',duration:'12M',header:{membershipOn:'2026-11-03'},cells:[{status:'ok',value:'0.478',nMembers:2,nWithData:2,display:'members'}]});
 for(const qs of ['scheme=sic&metric=roe','scheme=sw2021&metric=net_margin','scheme=sic&metric=revenue_sum&duration=3M'])expect((await get(qs)).status).toBe(400);
});

it('checks every public default against its source domain',async()=>{
 const {DEFAULT_LICENSES,DATASET_KEYS}=await import('@/lib/industry/licenses');
 const {datasetAllowed}=await import('@/lib/industry/audience');
 for(const key of DATASET_KEYS){
  expect(datasetAllowed(key,'admin'),key).toBe(true);
  if(DEFAULT_LICENSES[key]==='public')expect(datasetAllowed(key,'anon'),key).toBe(true);
 }
});
