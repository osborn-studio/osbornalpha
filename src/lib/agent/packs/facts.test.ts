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

it('never promotes a file-grade packet when the resolved archive has a JSON locator',async()=>{
 const seed=factFixture();
 seed.facts!.ineligible!.delete(FACT.cnPending);
 const packet={asOf:'2026-12-01',annual:{IS:[{values:{a:{factId:FACT.cnPending,grade:'file' as const}}}],BS:[],CF:[]}};
 const pack=await factsPack('financials',packet,createHandleRegistry(),memoryResolver(seed));
 expect(pack.rows).toMatchObject([{grade:'file',ref:{id:FACT.cnPending}}]);
 const blocked=await factsPack('financials',packet,createHandleRegistry(),memoryResolver(factFixture()));
 expect(blocked.rows).toEqual([]);
});

it('resolves a CN archive via its linked document when the provider has no filing URL',async()=>{
 const seed=factFixture();
 seed.facts!.ineligible!.delete(FACT.cnPending);
 const info=seed.facts!.infos!.find(i=>i.row.fact_id===FACT.cnPending)!;
 info.filing!.url=null;
 info.archive={sha256:'a'.repeat(64),locator:null,documentUrl:'https://example.org/sample.pdf',api:'sample'};
 const packet={asOf:'2026-12-01',annual:{IS:[{values:{a:{factId:FACT.cnPending}}}],BS:[],CF:[]}};
 expect((await factsPack('financials',packet,createHandleRegistry(),memoryResolver(seed))).rows).toMatchObject([{grade:'file'}]);
});
