import {expect,it,vi} from 'vitest';
import {memoryTableClient} from '../../db/memory-table-client';
import {fixtureGildataSource,loadFixtureBody} from '../../vendor/gildata/fixture-source';
import {memoryVendorRawStore} from '../../vendor/raw-store';
import {memoryVendorIndustryDb} from './db';
import {fixtureDirSource} from './fixtures-dir';
import {runGildataFinancials,runGildataMemberships} from './ingest';
import {swUniverse} from './sw2021-tree';
import {cnListView,cnDetailView,cnConstituentsView} from './page-read';

const opts={mode:'apply',level:2,triggeredBy:'script',fromYear:2024,toYear:2025} as const;
const dir='src/lib/vendor/gildata/fixtures/',universe=swUniverse(2).slice(0,5);
function setup(industries=universe){
 let date=new Date('2025-12-31T12:00:00Z');
 const now=()=>date;
 const empty=new Set<string>(),bad=new Set<string>();
 const gaps=new Map<string,string[]>();
 const source=fixtureGildataSource({now,resolve:r=>{
  const name=String(r.args.industry),industry=industries.find(i=>i.nameZh===name)!;
  if(empty.has(name))return loadFixtureBody(dir+'empty.json');
  if(bad.has(name))return 'invalid synthetic response';
  const prefix=r.templateId.endsWith('_members')?'members':'financials';
  const body=loadFixtureBody(dir+prefix+'-270100.json').replaceAll('半导体',name).replaceAll('270100',industry.gildataCode);
  const absent=gaps.get(name);
  if(prefix!=='financials'||!absent)return body;
  const rpc=JSON.parse(body),part=rpc.result.content[0],inner=JSON.parse(part.text),block=inner.results[0];
  const lines=block.table_markdown.split('\n').filter((line:string)=>!absent.includes(line.split('|')[4]));
  block.table_markdown=lines.join('\n');block.requested=block.returned=lines.length-2;
  part.text=JSON.stringify(inner);
  return JSON.stringify(rpc);
 }});
 return {db:memoryVendorIndustryDb(),tables:memoryTableClient(),raw:memoryVendorRawStore(),source,universe:industries,pageSize:3,
  now,setDate:(v:string)=>{date=new Date(v);},empty,bad,gaps,codeVersion:'test'};
}
it.each([[1,31,1],[2,134,3],[3,346,6]] as const)('plans level %i without dependencies',async(level,industries,runs_needed)=>{
 for(const job of [runGildataFinancials,runGildataMemberships])
  expect((await job({source:null,now:()=>new Date(),codeVersion:null},{...opts,level,mode:'plan'})).counts)
   .toEqual({level,industries,planned_calls:industries,page_calls:60,runs_needed});
});
it('previews just the selected page and rejects an out-of-range page without fetching',async()=>{
 const d=setup();d.empty.add(universe[4].nameZh);
 const dry={...opts,mode:'dry-run'} as const;
 expect(await runGildataMemberships(d,{...dry,page:2})).toMatchObject({counts:{page:2,pages:2,calls:2,industries_ok:1,industries_absent:1,members:6}});
 expect(await runGildataMemberships(d,{...dry,page:3})).toMatchObject({errors:[{code:'invalid_page'}]});
 expect(d.source.callsMade()).toBe(2);expect(await d.db.listRetrievals(10)).toEqual([]);
});
it('resumes a full level with evidence and parent links and reuses known absences without quarantine',async()=>{
 const d=setup();d.empty.add(universe[0].nameZh);
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:'success',counts:{complete:0,pending:2,fetched:3,industries_absent:1,calls:3}});
 expect(await d.db.listRuns()).toEqual([]);expect(d.tables.rows('dq_freshness')).toEqual([]);
 const first=await d.db.listRetrievals(10);
 expect(first.find(r=>r.outcome_reason==='empty_response')?.outcome).toBe('request_mismatch');
 d.setDate('2026-01-01T09:00:00Z');
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:'success',counts:{complete:1,pending:0,industries_absent:1,reused:3,covered_before:3,fetched:2,calls:2}});
 const run=(await d.db.activeRun('financials',2))!;
 expect(run).toMatchObject({generation:1,level:2,expected_grid:{codes:universe.slice(1).map(i=>i.indexCode),absent_codes:[universe[0].indexCode]},
  fetched_from:'2025-12-31T12:00:00.000Z',fetched_to:'2026-01-01T09:00:00.000Z',coverage_summary:{absent:1,reused:3}});
 for(const c of await d.db.classificationsOfRun(run.run_id)){
  const industry=universe.find(i=>i.indexCode===c.code)!;
  expect(c).toMatchObject({level:2,parent_code:industry.parentCode});
  const archived=first.find(r=>(r.request_canonical.args as {industry:string}).industry===industry.nameZh);
  if(archived){
   expect(c.retrieval_id).toBe(archived.retrieval_id);
   expect((await d.db.observationsOfRun(run.run_id,{code:c.code})).every(o=>o.retrieval_id===archived.retrieval_id)).toBe(true);
  }
 }
 expect(d.tables.rows('dq_quarantine')).toEqual([]);
 const l1={...d,source:fixtureDirSource(dir),universe:swUniverse(1).filter(i=>i.gildataCode==='270000')};
 expect((await runGildataFinancials(l1,{...opts,level:1})).status).toBe('success');
 expect(await d.db.activeRun('financials')).toMatchObject({generation:1,level:1});
 expect((await d.db.activeRun('financials',2))?.run_id).toBe(run.run_id);
});
it('bypasses recent retrievals and expires old ones',async()=>{
 const d=setup();
 for(const resumeHours of [72,0]){
  expect(await runGildataMemberships(d,{...opts,resumeHours})).toMatchObject({counts:{pending:2,covered_before:0,fetched:3}});
 }
 d.setDate('2026-01-03T12:00:01Z');
 expect(await runGildataMemberships(d,opts)).toMatchObject({counts:{pending:2,covered_before:0,fetched:3}});
 expect(await d.db.listRetrievals(20)).toHaveLength(9);
});
it('restarts across pages with a window that excludes the previous attempt',async()=>{
 const d=setup(),restart={...opts,resumeHours:1};
 await runGildataMemberships(d,opts);
 d.setDate('2025-12-31T13:00:01Z');
 expect(await runGildataMemberships(d,restart)).toMatchObject({counts:{covered_before:0,fetched:3,pending:2}});
 d.setDate('2025-12-31T13:45:00Z');
 expect(await runGildataMemberships(d,restart)).toMatchObject({counts:{covered_before:3,fetched:2,complete:1}});
 expect(await d.db.activeRun('memberships',2)).toMatchObject({fetched_from:'2025-12-31T13:00:01.000Z'});
});
it('records failed freshness for excessive absences and carries accepted rows over from a failed page',async()=>{
 const d=setup();d.bad.add(universe[0].nameZh);
 expect(await runGildataMemberships(d,opts)).toMatchObject({status:'failed',counts:{industries_failed:1}});
 expect(await d.db.listRuns()).toEqual([]);expect(d.tables.rows('dq_quarantine')).toHaveLength(1);
 d.bad.clear();
 expect(await runGildataMemberships(d,opts)).toMatchObject({status:'success',counts:{complete:1,reused:2,fetched:3}});
 const other=setup();other.empty.add(universe[0].nameZh);other.empty.add(universe[1].nameZh);
 await runGildataMemberships(other,opts);
 expect(await runGildataMemberships(other,opts)).toMatchObject({status:'failed',errors:[{code:'too_many_absent'}]});
 expect(other.tables.rows('dq_quarantine')).toEqual([]);expect(other.tables.rows('dq_freshness')).toMatchObject([{consecutive_errors:1}]);
 expect(await other.db.listRuns()).toEqual([]);
});
it('rejects archived data that no longer parses without fetching it again',async()=>{
 const d=setup();
 await runGildataMemberships(d,opts);
 vi.spyOn(d.raw,'get').mockResolvedValueOnce(new Uint8Array());
 expect(await runGildataMemberships(d,opts)).toMatchObject({status:'failed',counts:{fetched:2},errors:[{code:'stored_response_rejected',key:universe[0].indexCode}]});
 expect(await d.db.listRuns()).toEqual([]);
});
it('rejects period grids spanning a quarter boundary even with identical last rows',async()=>{
 const d=setup();d.setDate('2025-12-30T23:59:00Z');
 for(const industry of universe)d.gaps.set(industry.nameZh,['2025-12-31']);
 await runGildataFinancials(d,opts);
 d.setDate('2025-12-31T12:00:00Z');
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:'failed',errors:[{code:'period_grid_mismatch'}]});
 expect(await d.db.listRuns()).toEqual([]);
});
it('activates across pages with one interior gap and counts reused absent quarters',async()=>{
 const d=setup(),industry=universe[0],gap='2024-12-31';
 d.gaps.set(industry.nameZh,['2024-03-31',gap]);
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:'success',errors:[],counts:{complete:0,quarters_absent:2}});
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:'success',errors:[],counts:{complete:1,reused:3,quarters_absent:2,observations_missing:24}});
 const run=(await d.db.activeRun('financials',2))!;
 expect(run.expected_grid.period_ends).toContain(gap);
 const missing=(await d.db.observationsOfRun(run.run_id,{code:industry.indexCode})).filter(o=>o.period_end===gap);
 expect(missing).toHaveLength(12);
 for(const o of missing)expect(o).toMatchObject({status:'missing',missing_reason:'vendor_not_provided',value_text:null,locator:null});
});
it('activates with an archived ended series and a one-quarter lag at exactly 20% behind',async()=>{
 const industries=swUniverse(2).slice(0,11),d=setup(industries),[ended,lagging,absent]=industries;
 d.setDate('2026-12-07T12:00:00Z');
 const tail=['2024-09-30','2024-12-31','2025-03-31','2025-06-30','2025-09-30','2025-12-31'];
 d.gaps.set(ended.nameZh,tail);d.gaps.set(lagging.nameZh,['2024-12-31','2025-12-31']);d.empty.add(absent.nameZh);
 for(let i=0;i<3;i++){
  const result=await runGildataFinancials(d,opts);
  expect(result).toMatchObject({status:'success',errors:[],counts:{complete:0}});
  expect(result.counts).not.toHaveProperty('industries_behind');
 }
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:'success',errors:[],counts:{complete:1,reused:9,quarters_absent:8,industries_behind:2}});
 const run=(await d.db.activeRun('financials',2))!;
 expect(run.coverage_summary).toEqual({industries:10,absent:1,reused:9});
 const missing=(await d.db.observationsOfRun(run.run_id,{code:ended.indexCode})).filter(o=>tail.includes(o.period_end));
 expect(missing).toHaveLength(6*12);
 for(const o of missing)expect(o).toMatchObject({status:'missing',missing_reason:'vendor_not_provided',value_text:null,locator:null});
});
it.each([false,true])('checks one stale industry against the non-absent population (empty answer: %s)',async(hasAbsent)=>{
 const d=setup();d.gaps.set(universe[0].nameZh,['2025-12-31']);
 if(hasAbsent)d.empty.add(universe[4].nameZh);
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:'success',counts:{complete:0,industries_ok:3,quarters_absent:0,observations_missing:12}});
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:hasAbsent?'failed':'success',
  errors:hasAbsent?[{code:'period_grid_mismatch'}]:[],counts:{complete:hasAbsent?0:1,industries_behind:1}});
 expect(await d.db.listRuns()).toHaveLength(hasAbsent?0:1);
});
it.each([false,true])('uses the modal latest row and breaks ties toward the later date (tie: %s)',async(tie)=>{
 const d=setup();
 for(const industry of universe.slice(0,tie?2:3))d.gaps.set(industry.nameZh,['2025-12-31']);
 if(tie)d.empty.add(universe[4].nameZh);
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:'success',counts:{complete:0}});
 expect(await runGildataFinancials(d,opts)).toMatchObject({status:tie?'failed':'success',
  errors:tie?[{code:'period_grid_mismatch'}]:[],counts:{complete:tie?0:1,industries_behind:tie?2:0}});
});
it('reads the mapped level and marks every unrepresented list node missing',async()=>{
 const d=setup();d.empty.add(universe[0].nameZh);
 for(const job of [runGildataMemberships,runGildataFinancials]){
  await job(d,opts);expect((await job(d,opts)).counts.complete).toBe(1);
 }
 for(const dataset_key of ['scheme:sw2021:2021','vendor:gildata:industry-financials'])
  await d.tables.insert('industry_dataset_licenses',{dataset_key,status:'public'});
 const deps={...d,now:d.now(),isSignedIn:async()=>true,isAdmin:async()=>false};
 const q={metric:'revenue_yoy',basis:'annual'} as const,code=universe[1].indexCode;
 const list=await cnListView(deps,{...q,level:2});
 if(list.state!=='ok')throw Error(list.state);
 expect(list.nodes.map(n=>n.code)).toEqual(swUniverse(2).slice(0,50).map(i=>i.indexCode));
 expect(list.nodes.filter(n=>n.inRun)).toHaveLength(4);
 for(const cell of list.cells.filter(c=>!universe.slice(1).some(i=>i.indexCode===c.code)))
  expect(cell).toMatchObject({status:'missing',missingReason:'not_in_run',source:null});
 expect(await cnListView(deps,{...q,level:3})).toMatchObject({state:'empty'});
 expect(await cnDetailView(deps,{...q,code,window:'all'})).toMatchObject({state:'ok',node:{code,level:2,inRun:true},constituents:{total:6}});
 expect(await cnConstituentsView(deps,{code})).toMatchObject({state:'ok',node:{code,level:2,inRun:true},total:6});
});
