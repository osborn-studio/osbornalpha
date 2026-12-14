import {it,expect,vi} from 'vitest';
import {macroFixture} from '@/lib/evidence/fixtures/macro';
import {memoryResolver} from '@/lib/evidence';
import {macroPack} from './macro';

it('checks series access before reading, then selects the newest requested observations',async()=>{
 const seed=macroFixture();
 const rows=Array.from({length:26},(_,i)=>({...seed.macro!.rows![0],period_end:'2026-08-'+String(i+1).padStart(2,'0'),observation_id:'10000000-0000-4000-8000-'+String(i).padStart(12,'0')}));
 seed.macro!.rows=rows;
 const read=vi.fn(async()=>rows.map(r=>({...r,archive:seed.macro!.retrievals![0]})));
 const args={series_id:'US_UNRATE',periods:2};
 for(const series_id of ['unknown','US_UNRATE','US_VIX']){
  expect(await macroPack({...args,series_id},{origin:''},read)).toMatchObject({rows:[],note:expect.any(String)});
 }
 expect(read).not.toHaveBeenCalled();
 const ctx={origin:'',viewer:'admin' as const,asOf:'2026-12-01T00:00:00Z'};
 expect((await macroPack(args,ctx,async()=>rows)).rows).toEqual([]);
 for(const [periods,n] of [[2,2],[40,24],[undefined,8]] as const){
  const pack=await macroPack({...args,periods},ctx,read);
  expect(pack.rows).toHaveLength(n);
  expect(pack.rows[0].period).toBe('2026-08-26');
  const result=await memoryResolver(seed).resolve(pack.rows.map(r=>r.ref!),{audience:'public',locale:'zh',now:new Date()});
  expect(result.resolved.every(r=>r.state==='ok')).toBe(true);
 }
});
