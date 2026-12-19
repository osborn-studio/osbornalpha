import {it,expect} from 'vitest';
import {validateAnswer} from './validate';
import type {PackRow} from '../evidence-pack';

const fact:PackRow={handle:'F1',label:'Revenue',ref:{v:1,kind:'financial_fact',id:'30000000-0000-4000-8000-000000000001',as_of:'2026-01-01T00:00:00Z'},period:'2025',grade:'value',value_text:'12840',unit:'百万美元'};
const rows:Record<string,PackRow>={
 F1:fact,F2:{...fact,handle:'F2',value_text:'7.6278',unit:'pct',grade:'file'},
 F3:{...fact,handle:'F3',value_text:'0.076278',unit:'ratio'},
 F4:{...fact,handle:'F4',value_text:'1.005',unit:'USD'},
 F5:{...fact,handle:'F5',value_text:'9007199254740993',unit:'USD'},
 L1:{...fact,handle:'L1',grade:null,ref:null,value_text:'3',unit:'USD',live:{source:'sample',fetched_at:'2026-01-01T00:00:00Z'}},
};
const validate=(text:string)=>validateAnswer({text,handles:{get:h=>rows[h]}});
it.each([
 ['128.4 亿美元{{ev:F1}}','sourced','ok'],['12.84 billion USD{{ev:F1}}','sourced','ok'],
 ['128.4 亿人民币{{ev:F1}}','mismatch','mismatch'],['7.6%{{ev:F2}}','sourced','ok'],
 ['7.7%{{ev:F2}}','mismatch','mismatch'],['7.6%{{ev:F3}}','sourced','ok'],
 ['1.01{{ev:F4}}','sourced','ok'],['9007199254740992{{ev:F5}}','mismatch','mismatch'],
 ['3{{ev:F99}}','mismatch','unknown_handle'],['3.2{{ev:L1}}','live','ok'],
 ['10','unsourced','unmarked'],['两位数{{ev:F1}}','unsourced','unmarked'],
 ['7.63%{{calc:F3*100}}','derived','ok'],['6{{calc:L1*2}}','live','ok'],
 ['1{{calc:F2/0}}','mismatch','bad_expr'],['1{{calc:F8/2}}','mismatch','unknown_handle'],
 ['1{{calc:fn(F2)}}','mismatch','bad_expr'],['3{{calc:F2+1}}','mismatch','mismatch'],
 ['1{{calc:1}}','mismatch','bad_expr'],['3, followed by {{ev:F1}}','unsourced','unmarked'],
] as const)('%s → %s',(text,kind,check)=>{
 const out=validate(text);
 expect(out.citations).toMatchObject([{class:kind,check_result:check}]);
 expect(out.summary[kind]).toBe(1);
});
it('binds once per endpoint, downgrades file inputs and excludes the verdict',()=>{
 const out=validate('🌱1.01{{ev:F4}}–7.63{{calc:F2*1}} 10\n```json\n{"rating":"A","price":42}\n```');
 expect(out.clean).toBe('🌱1.01–7.63 10');
 expect(out.summary).toEqual({total:3,sourced:1,derived:1,live:0,unsourced:1,mismatch:0});
 expect(out.citations[1]).toMatchObject({grade:'file',inputs:['F2']});
 for(const c of out.citations)expect(out.clean.slice(c.char_start!,c.char_end!)).toBe(c.number_text);
});

it('keeps units inside annotated spans and excludes a trailing JSON object even after marks',()=>{
 const out=validate('营收 128.4 亿美元{{ev:F1}}\n{"target":37}');
 expect(out.citations).toMatchObject([{number_text:'128.4 亿美元',class:'sourced'}]);
 expect(out.clean).toBe('营收 128.4 亿美元');
});
it('rejects cross-currency amounts and conversions disguised as percentages',()=>{
 expect(validate('EUR 1.01{{ev:F4}}').summary.mismatch).toBe(1);
 expect(validate('1.01%{{ev:F4}}').summary.mismatch).toBe(1);
});
it('does not accept a mark across punctuation',()=>{
 expect(validate('42。\n{{ev:F1}}').summary.unsourced).toBe(1);
});
