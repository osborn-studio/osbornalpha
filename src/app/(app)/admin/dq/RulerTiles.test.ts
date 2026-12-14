import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createTranslator,type Messages} from 'next-intl';
import {expect,it} from 'vitest';
import {unmeasured,type RulerReading} from '@/lib/dq/rulers/types';
import type {TrendPoint} from '@/lib/dq/rulers/snapshot';
import zh from '../../../../../messages/zh/admin.json';
import en from '../../../../../messages/en/admin.json';
import {evaluateAll} from '@/lib/dq/freshness';
import {FreshnessTable} from './FreshnessTable';
import {RulerTiles} from './RulerTiles';

const measured:RulerReading={...unmeasured('gold'),status:'pass',value:1,numerator:7,denominator:7,measuredAt:'2026-11-01'};
const point:TrendPoint={date:'2026-11-01',value:1,status:'pass'};
for(const [locale,messages] of [['zh',zh],['en',en]] as const){
 const t=createTranslator<Messages>({locale,messages:messages.dq});
 const render=(reading:RulerReading,points:TrendPoint[]=[])=>renderToStaticMarkup(createElement(RulerTiles,{
  t,readings:[reading],trend:{gold:points},time:String,now:Date.parse('2026-11-14'),retry:()=>{},
 }));
 const text=(r:RulerReading)=>render(r).replace(/<[^>]+>/g,'');
 it(locale+' shows the freshness ratio and excluded count together',()=>{
  const reading={...measured,ruler:'freshness' as const,numerator:18,denominator:34,detail:{not_started:10}};
  expect(text(reading)).toContain('18 / 34');
  expect(text(reading)).toContain(locale==='zh'?'另 10 个未启动':'10 more not started');
  expect(text({...reading,detail:{not_started:0}})).toContain(locale==='zh'?'另 0 个未启动':'0 more not started');
  expect(text({...unmeasured('freshness',{not_started:10}),numerator:0,denominator:0})).toContain('0 / 0');
 });
 it(locale+' shows issuer coverage with and without a universe',()=>{
  const reading={...measured,ruler:'dual_source' as const,detail:{covered_issuers:2}};
  expect(text(reading)).toContain(locale==='zh'?'覆盖 2 家公司':'covers 2 companies');
  expect(text({...reading,detail:{...reading.detail,us_universe:90}})).toContain(locale==='zh'?'覆盖 2 家公司（共 90 家）':'covers 2 of 90 companies');
 });
 it(locale+' groups unlaunched datasets and warns about a prior success',()=>{
  const rows=evaluateAll([{dataset:'industry.marks',last_ok_at:'2026-11-01',consecutive_errors:2}],new Date('2026-11-02'),{})
   .filter(r=>['industry.marks','documents.upload'].includes(r.dataset));
  const html=renderToStaticMarkup(createElement(FreshnessTable,{t,rows,time:String}));
  expect(html).toContain(locale==='zh'?'未启动</h3>':'Not started</h3>');
  const group=html.split('</h3>').at(-1)!;
  expect(group).toContain('documents.upload');
  expect(group).toContain(rows.find(r=>r.dataset==='documents.upload')!.policy.notStarted);
  expect(group).not.toContain('industry.marks');
  expect(html).toContain(locale==='zh'?'industry.marks 已有成功记录':'industry.marks has a recorded success');
 });
 it(locale+' pass',()=>{expect(text(measured)).toContain('100%');expect(text(measured)).toContain(locale==='zh'?'通过':'Pass');});
 it(locale+' fail',()=>expect(text({...measured,status:'fail',value:0.5})).toContain(locale==='zh'?'不通过':'Fail'));
 it(locale+' stale',()=>expect(text({...measured,status:'stale'})).toContain(locale==='zh'?'13 天前量的':'Measured 13 days ago'));
 it(locale+' never prints zero for an unmeasured ruler',()=>{
  const output=text({...unmeasured('gold'),numerator:0,denominator:0});
  expect(output).toContain(locale==='zh'?'未量':'Not measured');
  expect(output).not.toMatch(/0|%/);
 });
 it(locale+' offers retry for a failed read',()=>expect(text(unmeasured('gold',{read_error:true}))).toContain(locale==='zh'?'重试':'Retry'));
 it(locale+' draws only consecutive measured weeks',()=>{
  expect(render(measured,[point])).not.toMatch(/<svg|<polyline/);
  expect(render(measured,[point,{...point,date:'2026-11-10'}])).not.toContain('<polyline');
  expect(render(measured,[point,{...point,date:'2026-11-02'}])).toContain('<polyline');
 });
}
