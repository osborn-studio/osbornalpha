import {expect,it} from 'vitest';
import {memoryResolver} from '@/lib/evidence';
import {FACT,factFixture} from '@/lib/evidence/fixtures/facts';
import {createHandleRegistry} from '@/lib/copilot/evidence-pack';
import {factsPack} from './facts';

it('shares US facts across statements and DCF without computed, withheld or retracted values',async()=>{
 const h=createHandleRegistry(), resolver=memoryResolver(factFixture());
 const packet={asOf:'2026-12-01',annual:{IS:[{values:{a:{factId:FACT.usOk},b:{factId:FACT.quarantined},c:{factId:FACT.cnPending,withheld:'citation_pending'}}}],BS:[],CF:[]}};
 const pack=await factsPack('financials',packet,h,resolver);
 expect(pack.rows).toMatchObject([{handle:'F1',grade:'value',value_text:'1000',unit:'USD'}]);
 expect(pack.note).toContain('2 项');
 const dcf=await factsPack('dcf',{factProvenance:{netDebt:{factIds:[FACT.usOk]}},result:999},h,resolver,new Date('2026-12-01'));
 expect(dcf.rows).toEqual(pack.rows);
 expect(dcf).not.toHaveProperty('result');
 const cn=await factsPack('dcf',{factProvenance:{netDebt:{factIds:[FACT.cnPending]}}},h,resolver);
 expect(cn.rows).toEqual([]);
 expect(cn.note).toBeTruthy();
});

it('withholds even an eligible fact if its drawer cannot establish a grade',async()=>{
 const seed=factFixture();
 seed.facts!.infos![0].filing!.url=null;
 const result=await factsPack('dcf',{factProvenance:{netDebt:{factIds:[FACT.usOk]}}},createHandleRegistry(),memoryResolver(seed));
 expect(result.rows).toEqual([]);
 expect(result.note).toContain('1 项');
});
