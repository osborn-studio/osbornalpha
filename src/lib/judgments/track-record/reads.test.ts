import {expect,it,vi} from 'vitest';
import {trackRecordReads} from './reads';

const from=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/supabase/anon',()=>({getAnonSupabase:()=>({from})}));

it('reads short anonymous pages through exhaustion, normalizing UTC and projecting macro fields',async()=>{
 const z='2026-01-01T00:00:00.000Z',offset='2026-01-01T00:00:00+00:00';
 const j={registered_at:offset,settle_after:'2025-12-31T16:00:00-08:00',settle_by:z,claim:{selected:'recovery'},
  condition:{params:{reference_period:'2026-01'},text:{zh:'复苏',en:'Recovery'}}};
 const pages=[[j],[{...j,registered_at:z,settle_after:null,settle_by:null}],[],
  [{settled_at:offset,realized:{value:'overheat',label:'overheat',unit:null,from:'2026-01-01',to:'2026-01-31',label_policy:'cutoff_vintage'}}],[]];
 const select=vi.fn().mockReturnThis();
 from.mockImplementation(()=>({select,eq:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),range:()=>({data:pages.shift(),error:null})}));
 const reads=trackRecordReads(),rows=await reads.judgments();
 expect(rows).toMatchObject([{registered_at:z,settle_after:z,settle_by:z,selected:'recovery',reference_period:'2026-01',
  condition_text:j.condition.text},{registered_at:z,settle_after:null,settle_by:null}]);
 expect(select.mock.calls[0][0]).not.toMatch(/inputs|\*/);
 expect(await reads.settlements()).toMatchObject([{settled_at:z,realized_class:'overheat'}]);
 expect(pages).toHaveLength(0);
});
