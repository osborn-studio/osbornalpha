import {createElement as h} from 'react';
import {renderToStaticMarkup as render} from 'react-dom/server';
import {createTranslator,type Messages} from 'next-intl';
import {it,expect} from 'vitest';
import {memoryTableClient} from '@/lib/db/memory-table-client';
import {loadDqDashboard} from '@/lib/dq/dashboard';
import {needsReview} from '@/lib/dq/dashboard-view';
import {evaluateAll,type FreshStatus} from '@/lib/dq/freshness';
import {readRulers} from '@/lib/dq/rulers';
import {publicRun} from '@/lib/evals/admin';
import zh from '../../../../../messages/zh/admin.json';
import en from '../../../../../messages/en/admin.json';
import {DispositionPanel} from './DispositionPanel';
import {EvalRunsTable} from './EvalRunsTable';
import {FreshnessTable} from './FreshnessTable';
import {NeedsAttention} from './NeedsAttention';
import {ReconciliationPairs} from './panels';
import {RulerTiles} from './RulerTiles';

const now=new Date('2026-12-13'),time=String;
const base=evaluateAll([],now,{})[0];
const statuses:FreshStatus[]=['fresh','stale','never_ok','error','disabled','one_off','review_due'];
const rows=statuses.map((status,i)=>({...base,dataset:'fixture.'+i,status,unscheduled:i===0,singleHost:i===1,
 staleDays:i===1?7:null,consecutiveErrors:i===3?2:0,lastErrorNote:i===3?'last_attempt_failed':null}));
it('includes warnings on still-fresh datasets but excludes disabled and one-off rows',()=>{
 expect(rows.filter(needsReview).map(r=>r.status)).toEqual(['fresh','stale','never_ok','error','review_due']);
});
for(const [locale,messages] of [['zh',zh],['en',en]] as const){
 const t=createTranslator<Messages>({locale,messages:messages.dq,onError:e=>{throw e;}});
 it(locale+' renders all statuses and independent flags',()=>{
  const html=render(h(FreshnessTable,{t,rows,time}));
  for(const r of rows)expect(html).toContain(t('freshness.'+r.status,{n:r.staleDays??r.consecutiveErrors}));
  for(const flag of ['unscheduled','singleHost'])expect(html).toContain(t('freshness.'+flag));
 });
 it(locale+' keeps the five ruler tiles separate from the five nonzero attention rows',async()=>{
  const db=memoryTableClient();
  await db.insert('dq_quarantine',{dataset:'fixture',id:'q',status:'open',reason_code:'gap',created_at:'2026-11-01'});
  const readings=await readRulers(db,now);
  expect(render(h(RulerTiles,{t,readings,time,trend:{},now:now.getTime(),retry:()=>{}})).match(/data-ruler=/g)).toHaveLength(5);
  const data=await loadDqDashboard(db,{page:1,pageSize:50},now);
  data.freshness=[];
  const show=(pending:number)=>render(h(NeedsAttention,{t,data,readings,pending}));
  expect(show(0).match(/<strong/g)).toHaveLength(2);
  const pair=data.reconciliationsByPair['us.companyfacts_vs_ixbrl'];
  pair.unlinked=2;
  readings.find(r=>r.ruler==='freshness')!.detail.unresolved_over_3d=1;
  expect(show(1).match(/<strong/g)).toHaveLength(5);
  const groups=[{pair:'us.companyfacts_vs_ixbrl',n:2,reason:'period_mismatch',oldestAt:'2026-12-03'}];
  expect(render(h(ReconciliationPairs,{t,time,byPair:data.reconciliationsByPair,groups}))).toContain(t('pairs.period_mismatch'));
  const empty=await readRulers(memoryTableClient(),now);
  pair.unlinked=0;
  expect(render(h(NeedsAttention,{t,data,readings:empty,pending:0}))).toContain(t('attention.none'));
 });
 it(locale+' links to the run detail and keeps bulk decisions out of read-only markup',()=>{
  const run=publicRun({run_id:'abc',kind:'official_reconciliation',set_id:'fernvale',mode:'report',status:'running',started_at:'2026-11-03'});
  const gold={id:'fernvale',total:1,agreed:1,mismatches:0,pending:1,sample:[{id:'Fernvale',url:'https://example.invalid',value:'17',table:3,element:'f-7',row:2,result:undefined}]};
  expect(render(h(EvalRunsTable,{t,time,gold,runs:{runs:[run],gate_failing_30d:0,refreshed_at:''}}))).toContain('/api/admin/evals/abc');
  const rule={dataset:'fixture',reason_code:'gap',rule_id:'a',selector_id:'all_open_for_reason' as const,selector_params:{},action:'reject',
   rationale:'duplicate',status:'approved',applied_count:2,preview_count:2,created_at:'2026-12-13',approved_at:'2026-12-13',approved_by:'fixture',revoked_at:null,revoked_by:null};
  const html=render(h(DispositionPanel,{t,time,manual:[],data:{rules:[rule],reasons:[]},reload:()=>{}}));
  expect(html).toContain(t('dispositions.desktop'));
  expect(html).toContain(t('dispositions.approved'));
  expect(html).not.toContain('<button');
 });
}
