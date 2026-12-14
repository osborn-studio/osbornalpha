import {it,expect} from 'vitest';
import {createHandleRegistry,renderPackForModel,truncateJson} from './evidence-pack';

it('counts per prefix, deduplicates references and drops only complete older rows',()=>{
 const h=createHandleRegistry();
 const input={label:'Revenue',unit:'USD',value_text:'1.200',period:'2024',grade:'value',ref:{v:1,kind:'financial_fact',id:'hidden',as_of:'2026-01-01T00:00:00Z'}} as const;
 const first=h.assign('F',input);
 expect(h.assign('F',input)).toBe(first);
 expect(h.get('F1')).toBe(first);
 expect(h.assign('L',{...input,grade:null,ref:null}).handle).toBe('L1');
 const next=h.assign('F',{...input,period:'2025',ref:{...input.ref,id:'other'}});
 expect(h.all()).toHaveLength(3);
 const pack={tool:'financials',rows:[first,next],omitted:0};
 const text=renderPackForModel(pack,55);
 expect(text).toMatch(/^F2 .*2025.*1\.200.*USD.*值级\n（另有 1 行未列出）$/);
 expect(text.length).toBeLessThanOrEqual(55);
 expect(renderPackForModel(pack,16000)).not.toMatch(/hidden|financial_fact|as_of/);
 expect(JSON.parse(truncateJson({long:'x'.repeat(50),a:1},10))).toEqual({a:1});
});
