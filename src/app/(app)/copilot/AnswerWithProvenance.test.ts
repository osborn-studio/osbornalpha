import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {NextIntlClientProvider} from 'next-intl';
import {it,expect} from 'vitest';
import market from '../../../../messages/zh/market.json';
import research from '../../../../messages/zh/research.json';
import {validateAnswer,annotatedOutput} from '@/lib/copilot/citation/validate';
import type {PackRow} from '@/lib/copilot/evidence-pack';
import {AnswerWithProvenance,copyAnnotated} from './AnswerWithProvenance';

const row:PackRow={handle:'F1',label:'示例',period:'2025',grade:'value',value_text:'42',unit:'USD',
 ref:{v:1,kind:'financial_fact',id:'30000000-0000-4000-8000-000000000001',as_of:'2026-10-10T00:00:00Z'}};
function output(text:string){
 const handles={get:(handle:string):PackRow|undefined=>handle==='F1'?row:handle==='F2'?{...row,handle,grade:'file'}:undefined};
 return annotatedOutput(validateAnswer({text,handles}),handles);
}
it.each([
 ['42{{ev:F1}} 21{{calc:F1/2}}','data-prov="derived"'],
 ['约三成','没有出处'],
 ['43{{ev:F1}}','与出处不符'],
 ['暂无数据','macro_series'],
 ['42{{ev:F2}}','未与原始公告逐值核对'],
 ['业务情况','本次回答没有数字'],
])('renders the answer state %s',(text,expected)=>{
 const children=createElement(AnswerWithProvenance,{...output(text),failedTools:text==='暂无数据'?['macro_series']:[]});
 const markup=renderToStaticMarkup(createElement(NextIntlClientProvider,{locale:'zh',timeZone:'UTC',messages:{market,research},children}));
 expect(markup).toContain(expected);
 expect(markup).not.toContain('{{ev:');
});
it('copies labels and keeps the answer order',()=>{
 const {answer}=output('42{{ev:F1}} 21{{calc:F1/2}} 8');
 expect(copyAnnotated(answer,k=>k)).toBe('42[F1] 21[derived] 8[unsourced]');
});
