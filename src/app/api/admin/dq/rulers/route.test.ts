import {expect,it,vi} from 'vitest';
import {AdminForbidden,AdminUnauthenticated,requireAdminUser} from '@/lib/admin/auth';
import {memoryTableClient} from '@/lib/db/memory-table-client';
import {getAdminSupabase} from '@/lib/supabase/admin';
import {GET} from './route';

vi.mock('@/lib/admin/auth',async original=>({...await original<typeof import('@/lib/admin/auth')>(),requireAdminUser:vi.fn()}));
vi.mock('@/lib/supabase/admin',()=>({getAdminSupabase:vi.fn()}));
vi.mock('@/lib/db/table-client',async original=>({...await original<typeof import('@/lib/db/table-client')>(),supabaseTableClient:vi.fn(c=>c)}));

it.each([[new AdminForbidden(),403],[new AdminUnauthenticated(),401]] as const)('guards reads for %s',async(error,status)=>{
 vi.mocked(requireAdminUser).mockRejectedValueOnce(error);
 expect((await GET()).status).toBe(status);
 expect(getAdminSupabase).not.toHaveBeenCalled();
});
it('isolates a failed ruler and returns all six trends',async()=>{
 const c=memoryTableClient(),select=c.select;
 c.select=async(table,...args)=>{
  if(table==='dq_eval_runs')throw new Error('private');
  return select(table,...args);
 };
 vi.mocked(getAdminSupabase).mockReturnValueOnce(c as unknown as ReturnType<typeof getAdminSupabase>);
 const res=await GET();
 expect(res.status).toBe(200);
 const {readings,trend,snapshotAt}=await res.json();
 expect(readings).toHaveLength(6);
 expect(readings.filter((r:{detail:{read_error?:boolean}})=>r.detail.read_error)).toEqual([
  expect.objectContaining({ruler:'gold',status:'unmeasured',detail:{read_error:true}})]);
 expect(Object.keys(trend).sort()).toEqual(['calibration','dual_source','freshness','gold','provenance','quarantine']);
 expect(snapshotAt).toBeNull();
});

it('keeps the other trends and snapshot time when one trend fails',async()=>{
 const c=memoryTableClient(),select=c.select,stamp=new Date().toISOString();
 await c.insert('dq_ruler_snapshots',{snapshot_date:stamp.slice(0,10),computed_at:stamp,ruler:'gold',value:null,status:'unmeasured'});
 c.select=async(table,match,opts)=>{
  if(table==='dq_ruler_snapshots'&&match.ruler==='dual_source')throw new Error('private');
  return select(table,match,opts);
 };
 vi.mocked(getAdminSupabase).mockReturnValueOnce(c as unknown as ReturnType<typeof getAdminSupabase>);
 const {readings,trend,snapshotAt}=await (await GET()).json();
 expect(snapshotAt).toBe(stamp);
 expect(trend.gold).toEqual([{date:stamp.slice(0,10),value:null,status:'unmeasured'}]);
 expect(trend.dual_source).toEqual([]);
 expect(readings).toContainEqual(expect.objectContaining({ruler:'dual_source',status:'unmeasured',detail:{read_error:true}}));
});
