import {expect,it,vi} from 'vitest';
import {memoryTableClient} from '../../db/memory-table-client';
import {memoryVendorRawStore} from '../../vendor/raw-store';
import {VendorError} from '../../vendor/source';
import {fixtureGildataSource,loadFixtureBody} from '../../vendor/gildata/fixture-source';
import {GildataParseError} from '../../vendor/gildata/envelope';
import {fixtureDirSource} from './fixtures-dir';
import {memoryVendorIndustryDb,VendorDbError} from './db';
import {runGildataFinancials,runGildataMemberships} from './ingest';
import {SW2021_L1_GILDATA} from './sw2021-gildata-codes';
import {swUniverse} from './sw2021-tree';
const setup=()=>({db:memoryVendorIndustryDb(),tables:memoryTableClient(),raw:memoryVendorRawStore(),
 source:fixtureDirSource('src/lib/vendor/gildata/fixtures'),codeVersion:'test',now:()=>new Date('2026-11-24Z'),
 universe:SW2021_L1_GILDATA.filter(x=>['270000','480000'].includes(x.gildataCode))});
const opts={mode:'apply',triggeredBy:'script',fromYear:2024,toYear:2025} as const;
it('plans without fetching, previews the full grid without writes',async()=>{
 const d=setup();
 const writes=[vi.spyOn(d.raw,'put'),vi.spyOn(d.db,'recordRetrieval'),vi.spyOn(d.db,'createRun'),
 vi.spyOn(d.tables,'insert'),vi.spyOn(d.tables,'select'),vi.spyOn(d.tables,'update'),vi.spyOn(d.tables,'upsert')];
 expect((await runGildataFinancials(d,{...opts,mode:'plan'})).counts).toEqual({level:1,industries:2,planned_calls:2,page_calls:60,runs_needed:1});
 expect(d.source.callsMade()).toBe(0);
 const preview=await runGildataFinancials(d,{...opts,mode:'dry-run'});
 expect(preview).toMatchObject({status:'dry_run',counts:{calls:2,industries_ok:2,periods:16,would_change:1}});
 expect(preview.counts.observations_ok+preview.counts.observations_missing).toBe(192);
 for(const spy of writes)expect(spy).not.toHaveBeenCalled();
 expect(await d.db.listRuns()).toEqual([]);
});
it('activates memberships once, retains each retrieval and refuses partial apply',async()=>{
 const d=setup();
 expect(await runGildataMemberships(d,{...opts,l1Codes:['801080.SI']})).toMatchObject({errors:[{code:'subset_apply_refused'}]});
 d.universe=d.universe.slice(0,1);
 expect(await runGildataMemberships(d,opts)).toMatchObject({status:'success',counts:{members:6}});
 expect(await runGildataMemberships(d,opts)).toMatchObject({status:'success',counts:{unchanged:1}});
 expect(await d.db.listRuns()).toHaveLength(1);
 expect(await d.db.listRetrievals(10)).toHaveLength(2);
});
const emptyMembersBody=(zeroRow:boolean)=>{
 const rpc=JSON.parse(loadFixtureBody('src/lib/vendor/gildata/fixtures/empty.json')),part=rpc.result.content[0];
 if(zeroRow)part.text=JSON.stringify({code:0,results:[{api_name:'行业成分股',requested:0,returned:0,description:'synthetic',table_markdown:''}]});
 return JSON.stringify(rpc);
};
it('archives a zero-row membership answer as absent and completes the paged level-2 apply',async()=>{
 const d=setup(),universe=swUniverse(2).slice(0,5),absent=universe[0];
 const source=fixtureGildataSource({now:d.now,resolve:r=>{
  const industry=universe.find(i=>i.nameZh===r.args.industry)!;
  return industry===absent?emptyMembersBody(true):loadFixtureBody('src/lib/vendor/gildata/fixtures/members-270100.json')
   .replaceAll('半导体',industry.nameZh);
 }});
 const paged={...d,source,universe,pageSize:3},level2={...opts,level:2} as const;
 expect(await runGildataMemberships(paged,level2)).toMatchObject({status:'success',errors:[],counts:{complete:0,pending:2,industries_absent:1}});
 expect(await d.db.listRetrievals(10)).toContainEqual(expect.objectContaining({outcome:'request_mismatch',outcome_reason:'empty_response'}));
 expect(await runGildataMemberships(paged,level2)).toMatchObject({status:'success',errors:[],counts:{complete:1,pending:0,industries_absent:1,reused:3}});
 expect(await d.db.activeRun('memberships',2)).toMatchObject({expected_grid:{codes:universe.slice(1).map(i=>i.indexCode),absent_codes:[absent.indexCode]}});
 expect(d.tables.rows('dq_quarantine')).toEqual([]);
});
it.each([['no blocks',false],['a zero-row block',true]] as const)('fails level-1 membership apply with %s',async(_form,zeroRow)=>{
 const d=setup(),universe=d.universe.slice(0,1),source=fixtureGildataSource({now:d.now,resolve:()=>emptyMembersBody(zeroRow)});
 expect(await runGildataMemberships({...d,source,universe},opts)).toMatchObject({status:'failed',counts:{industries_failed:1},
  errors:[{code:'request_mismatch:empty_response',key:universe[0].indexCode}]});
 expect(await d.db.listRuns()).toEqual([]);expect(d.tables.rows('dq_quarantine')).toHaveLength(1);
});
function wrongMembersBody(price=1){
 const rpc=JSON.parse(emptyMembersBody(false));
 rpc.result.content[0].text=JSON.stringify({code:0,results:[
  {api_name:'指数成分股',requested:1,returned:1,description:'synthetic',
   table_markdown:`|聚源代码|指数名称|指数成分股代码|指数成分股名称|权重(%)|收盘价(元)|纳入日期|
|---|---|---|---|---|---|---|
|1|虚构指数|999999|虚构指数样本|1|${price}|2026-01-01|`},
  {api_name:'成分股行业分布',requested:1,returned:1,description:'synthetic',
   table_markdown:'|聚源代码|指数名称|行业分类标准|行业名称|行业代码|成分个数|\n|---|---|---|---|---|---|\n|1|虚构指数|虚构标准|虚构行业|999999|1|'},
 ]});
 return JSON.stringify(rpc);
}
const level3={...opts,level:3} as const;
const members3=(name:string)=>loadFixtureBody('src/lib/vendor/gildata/fixtures/members-270102.json').replaceAll('分立器件',name);
it('stores only membership rows from the alternate wording and links them to its version-2 evidence',async()=>{
 const d=setup(),universe=swUniverse(3).slice(0,1),[industry]=universe;
 const source=fixtureGildataSource({now:d.now,resolve:r=>r.templateVersion===1?wrongMembersBody():members3(industry.nameZh)});
 const paged={...d,source,universe};
 expect(await runGildataMemberships(paged,level3)).toMatchObject({status:'success',errors:[],counts:{
  complete:1,pending:0,calls:2,industries_ok:1,industries_failed:0,industries_absent:0,industries_wrong_interface:0,
 }});
 const run=(await d.db.activeRun('memberships',3))!;
 const rows=await d.db.membershipsOfRun(run.run_id,industry.indexCode);
 expect(rows.map(r=>r.security_code)).toEqual(['993000','993001','993002','993003','993004','993005']);
 const retrievals=await d.db.listRetrievals(10),accepted=retrievals.find(r=>r.outcome==='ok');
 expect(accepted).toMatchObject({query_template_id:'sw_l3_members',query_template_version:2,api_names_returned:['行业成分股']});
 expect(new Set(rows.map(r=>r.retrieval_id))).toEqual(new Set([accepted?.retrieval_id]));
 expect(retrievals).toContainEqual(expect.objectContaining({query_template_version:1,outcome:'request_mismatch',outcome_reason:'unexpected_api_name',
  api_names_returned:['指数成分股','成分股行业分布']}));
 expect(await runGildataMemberships(paged,level3)).toMatchObject({status:'success',errors:[],counts:{calls:0,unchanged:1}});
 expect(source.callsMade()).toBe(2);
});
it('activates at exactly one fifth wrong-interface and does not fetch either wording again within the reuse window',async()=>{
 const d=setup(),universe=swUniverse(3).slice(0,5),[wrong]=universe;
 let calls=0;
 const source=fixtureGildataSource({now:d.now,resolve:r=>r.args.industry===wrong.nameZh?wrongMembersBody(++calls):members3(String(r.args.industry))});
 const paged={...d,source,universe};
 expect(await runGildataMemberships(paged,level3)).toMatchObject({status:'success',errors:[],counts:{
  complete:1,pending:0,calls:6,industries_ok:4,industries_failed:0,industries_absent:0,industries_wrong_interface:1,
 }});
 const run=(await d.db.activeRun('memberships',3))!;
 expect(run.expected_grid).toEqual({codes:universe.slice(1).map(i=>i.indexCode),wrong_interface_codes:[wrong.indexCode]});
 expect(await d.db.membershipsOfRun(run.run_id,wrong.indexCode)).toEqual([]);
 const rejected=(await d.db.listRetrievals(10)).filter(r=>r.outcome_reason==='unexpected_api_name');
 expect(rejected.map(r=>r.query_template_version).sort()).toEqual([1,2]);
 expect(new Set(rejected.map(r=>r.sha256)).size).toBe(2);
 const callsBefore=source.callsMade();
 expect(await runGildataMemberships(paged,level3)).toMatchObject({status:'success',errors:[],counts:{
  complete:1,calls:0,reused:5,industries_failed:0,industries_wrong_interface:1,unchanged:1,
 }});
 expect(source.callsMade()).toBe(callsBefore);
});
it('refuses to activate when more than a fifth of level-3 industries answer with the wrong interface',async()=>{
 const d=setup(),universe=swUniverse(3).slice(0,4);
 const source=fixtureGildataSource({now:d.now,resolve:r=>r.args.industry===universe[0].nameZh?wrongMembersBody():members3(String(r.args.industry))});
 expect(await runGildataMemberships({...d,source,universe},level3)).toMatchObject({status:'failed',errors:[{code:'too_many_wrong_interface'}],counts:{
  complete:0,pending:0,industries_failed:0,industries_wrong_interface:1,
 }});
 expect(await d.db.activeRun('memberships',3)).toBeNull();
});
it('reuses a version-1 wrong interface while refetching a version-2 schema rejection',async()=>{
 const d=setup(),universe=swUniverse(3).slice(0,5),[industry]=universe,versions:number[]=[];
 const source=fixtureGildataSource({now:d.now,resolve:r=>{
  if(r.args.industry!==industry.nameZh)return members3(String(r.args.industry));
  versions.push(r.templateVersion);
  if(r.templateVersion===1)return wrongMembersBody();
  return versions.length===2?'invalid response':emptyMembersBody(true);
 }});
 const paged={...d,source,universe};
 expect(await runGildataMemberships(paged,level3)).toMatchObject({status:'failed',counts:{industries_failed:1,industries_wrong_interface:0}});
 expect(await runGildataMemberships(paged,level3)).toMatchObject({status:'success',errors:[],counts:{
  complete:1,calls:1,industries_failed:0,industries_absent:1,industries_wrong_interface:0,
 }});
 expect(versions).toEqual([1,2,2]);
 expect((await d.db.activeRun('memberships',3))?.expected_grid).toEqual({codes:universe.slice(1).map(i=>i.indexCode),absent_codes:[industry.indexCode]});
});
it('keeps the strict level-1 wrong-interface failure and does not send an alternate wording',async()=>{
 const d=setup(),universe=d.universe.slice(0,1),source=fixtureGildataSource({now:d.now,resolve:()=>wrongMembersBody()});
 expect(await runGildataMemberships({...d,source,universe},opts)).toMatchObject({status:'failed',counts:{calls:1,industries_failed:1,members:0},
  errors:[{code:'request_mismatch:unexpected_api_name',key:universe[0].indexCode}]});
 expect(await d.db.listRuns()).toEqual([]);
 expect(d.tables.rows('dq_quarantine')).toHaveLength(1);
});
it('retains rejected bytes and quarantine references, without exposing body text',async()=>{
 const d=setup(),source=fixtureGildataSource({resolve:()=>'sensitive invalid body'});
 const receipt=await runGildataFinancials({...d,source},opts);
 expect(receipt).toMatchObject({status:'failed',counts:{industries_failed:2,calls:2}});
 expect(JSON.stringify(receipt)).not.toContain('sensitive');
 const [r]=await d.db.listRetrievals(10);
 expect(new TextDecoder().decode(await d.raw.get(r.vendor,r.sha256))).toBe('sensitive invalid body');
 expect(d.tables.rows('dq_quarantine')).toHaveLength(2);
 expect(d.tables.rows('ingest_batches')[0].status).toBe('failed');
 expect(d.tables.rows('dq_freshness')[0].consecutive_errors).toBe(1);
 expect(await d.db.listRuns()).toEqual([]);
});
it('halts on auth and deadline, and fails a generation after staging errors',async()=>{
 const d=setup();
 expect(await runGildataFinancials(d,{...opts,deadlineMs:0})).toMatchObject({errors:[{code:'time_budget_exceeded'}]});
 expect(d.source.callsMade()).toBe(0);
 const fetch=vi.spyOn(d.source,'fetch').mockRejectedValue(new VendorError('vendor_auth_failed','sensitive'));
 expect(await runGildataFinancials(d,{...opts,mode:'dry-run'})).toMatchObject({errors:[{code:'vendor_auth_failed',key:'801080.SI'}]});
 expect(fetch).toHaveBeenCalledTimes(1);fetch.mockRestore();
 vi.spyOn(d.db,'activateRun').mockRejectedValue(new VendorDbError('incomplete_grid'));
 expect(await runGildataFinancials(d,opts)).toMatchObject({errors:[{code:'incomplete_grid'}]});
 expect(await d.db.listRuns()).toMatchObject([{status:'failed'}]);
});

it('stores a valid failure code and preserves the original activation error in the receipt',async()=>{
 const d=setup();
 vi.spyOn(d.db,'activateRun').mockRejectedValue(new GildataParseError('parse_failed','invalid_number'));
 const receipt=await runGildataFinancials(d,opts);
 expect(receipt.errors).toEqual([{code:'parse_failed:invalid_number'}]);
 expect(await d.db.listRuns()).toMatchObject([{status:'failed',failure_code:'parse_failed_invalid_number'}]);
});

it('validates apply dependencies before fetching and previews without any database',async()=>{
 const d=setup();
 expect(await runGildataFinancials({...d,codeVersion:null},opts)).toMatchObject({errors:[{code:'code_version_unavailable'}]});
 for(const name of ['source','raw','db','tables'] as const)
  expect(await runGildataFinancials({...d,[name]:undefined},opts)).toMatchObject({errors:[{code:'deps_unavailable'}]});
 expect(d.source.callsMade()).toBe(0);
 const result=await runGildataFinancials({...d,db:undefined},{...opts,mode:'dry-run'});
 expect(result.status).toBe('dry_run');expect(result.counts).not.toHaveProperty('would_change');
});
it('preserves the active generation after mixed outcomes and quarantines only evidence references',async()=>{
 const d=setup();
 await runGildataFinancials(d,opts);
 const previous=await d.db.activeRun('financials');
 const source=fixtureGildataSource({resolve:()=>loadFixtureBody('src/lib/vendor/gildata/fixtures/financials-270000.json')});
 const result=await runGildataFinancials({...d,source},opts);
 expect(result).toMatchObject({status:'failed',counts:{industries_ok:1,industries_failed:1},errors:[{code:'request_mismatch:industry_mismatch',key:'801780.SI'}]});
 expect(d.tables.rows('ingest_batches').at(-1)?.status).toBe('failed');
 expect(await d.db.activeRun('financials')).toEqual(previous);
 expect(Object.keys(d.tables.rows('dq_quarantine')[0].payload as object).sort()).toEqual(['index_code','outcome','reason','retrieval_id','sha256']);
 expect(await d.db.listRuns('financials')).toHaveLength(1);
});

it('completes a paged level-2 apply with an archived late start but rejects the same response at level 1',async()=>{
 const d=setup(),universe=swUniverse(2).slice(0,2),late=universe[0];
 const template=loadFixtureBody('src/lib/vendor/gildata/fixtures/financials-270100.json');
 const rpc=JSON.parse(template),part=rpc.result.content[0],inner=JSON.parse(part.text),block=inner.results[0];
 block.table_markdown=block.table_markdown.split('\n').filter((line:string)=>!line.includes('2024-03-31')).join('\n');
 block.requested--;block.returned--;part.text=JSON.stringify(inner);
 const lateBody=JSON.stringify(rpc);
 const source=fixtureGildataSource({now:d.now,resolve:r=>{
  const industry=universe.find(i=>i.nameZh===r.args.industry)!;
  return (industry===late?lateBody:template).replaceAll('半导体',industry.nameZh).replaceAll('270100',industry.gildataCode);
 }});
 const paged={...d,source,universe,pageSize:1},level2={...opts,level:2} as const;
 expect(await runGildataFinancials(paged,level2)).toMatchObject({status:'success',errors:[],counts:{pending:1,complete:0}});
 expect(await runGildataFinancials(paged,level2)).toMatchObject({status:'success',errors:[],counts:{pending:0,complete:1,reused:1}});
 const run=(await d.db.activeRun('financials',2))!;
 const leading=(await d.db.observationsOfRun(run.run_id,{code:late.indexCode})).filter(o=>o.period_end==='2024-03-31');
 expect(leading).toHaveLength(12);
 for(const o of leading)expect(o).toMatchObject({status:'missing',missing_reason:'vendor_not_provided',value_text:null,locator:null});
 const l1=d.universe[0],strictSource=fixtureGildataSource({now:d.now,resolve:()=>
  lateBody.replaceAll('半导体',l1.nameZh).replaceAll('270100',l1.gildataCode)});
 expect(await runGildataFinancials({...d,source:strictSource,universe:[l1]},opts)).toMatchObject({status:'failed',
  errors:[{code:'request_mismatch:period_missing',key:l1.indexCode}]});
});

it('preserves both original level-1 fixture hashes',async()=>{
 const d=setup();
 await runGildataFinancials(d,opts);await runGildataMemberships(d,opts);
 expect((await d.db.activeRun('financials',1))?.content_hash).toBe('2fa4e9ed12d33f643d52fbf7c957e09debc508e372d895e09e77aa48734f1746');
 expect((await d.db.activeRun('memberships',1))?.content_hash).toBe('68b5431d6cd1b79e225fb8db00429a7568f81a92afde180edfe23f836b327c8c');
});
