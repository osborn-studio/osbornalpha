import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createTranslator,type Messages} from 'next-intl';
import {expect,it} from 'vitest';
import {unmeasured,type RulerReading} from '@/lib/dq/rulers/types';
import type {TrendPoint} from '@/lib/dq/rulers/snapshot';
import zh from '../../../../../messages/zh/admin.json';
import en from '../../../../../messages/en/admin.json';
import {RulerTiles} from './RulerTiles';

const measured:RulerReading={...unmeasured('gold'),status:'pass',value:1,numerator:7,denominator:7,measuredAt:'2026-11-01'};
const point:TrendPoint={date:'2026-11-01',value:1,status:'pass'};
for(const [locale,messages] of [['zh',zh],['en',en]] as const){
 const t=createTranslator<Messages>({locale,messages:messages.dq});
 const render=(reading:RulerReading,points:TrendPoint[]=[])=>renderToStaticMarkup(createElement(RulerTiles,{
  t,readings:[reading],trend:{gold:points},time:String,now:Date.parse('2026-11-14'),retry:()=>{},
 }));
 const text=(r:RulerReading)=>render(r).replace(/<[^>]+>/g,'');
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
