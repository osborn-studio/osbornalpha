import {gradeOf} from '@/lib/evidence/grade';
import {it,expect,vi} from 'vitest';
import {industryFixture,RUN} from '@/lib/evidence/fixtures/industry';
import {memoryResolver} from '@/lib/evidence';
import {industryPack} from './industry';

it('only reads SIC and identifies each cell by active run and period',async()=>{
 const args={scheme:'sic',code:'3571',metric:'net_margin'};
 const seed=industryFixture();
 const cell=seed.industry!.cells![0];
 cell.key.metric=args.metric;
 Object.assign(cell.row!,{manifestHash:'a'.repeat(64),updatedAt:'2026-11-01'});
 const read=vi.fn(async()=>[{runId:RUN.sic,periodStart:'2025-01-01',periodEnd:'2025-12-31',value:'0.201',unit:'ratio',
   duration:'12M',manifestHash:'a'.repeat(64),updatedAt:'2026-11-01',activatedAt:'2026-11-10',methodVersion:'fixture/1'}]);
 const ctx={origin:'',asOf:'2026-12-01T00:00:00Z'};
 expect(await industryPack({...args,scheme:'sw2021'},ctx,read)).toMatchObject({rows:[],note:expect.any(String)});
 expect(read).not.toHaveBeenCalled();
 expect((await industryPack(args,ctx,async()=> (await read()).map(r=>({...r,manifestHash:null})))).rows).toEqual([]);
 const pack=await industryPack(args,ctx,read);
 expect(pack.rows).toHaveLength(1);
 const result=await memoryResolver(seed).resolve([pack.rows[0].ref!],{audience:'public',locale:'zh',now:new Date()});
 const drawer=result.resolved[0].drawer;
 expect(drawer&&'source' in drawer&&gradeOf(drawer)).toBe(pack.rows[0].grade);
 expect(result.resolved[0].state).toBe('ok');
 expect(result.resolved[0].display.fact?.slots.value).toEqual({value_text:'0.201',unit:'ratio'});
});
