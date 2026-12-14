import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {memoryTableClient} from '@/lib/db/memory-table-client';
import {GET} from './route';

const dispatch=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/observability/delivery',()=>({dispatchOperationalAlert:dispatch}));
vi.mock('@/lib/supabase/admin',()=>({getAdminSupabase:()=>({})}));
vi.mock('@/lib/db/table-client',async original=>({...await original<object>(),supabaseTableClient:()=>db}));
let db:ReturnType<typeof memoryTableClient>;
const run=(secret='test')=>GET(new Request('https://example.test/api/cron/dq-digest',{headers:{authorization:'Bearer '+secret}}));
const snapshots='dq_ruler_snapshots';
beforeEach(()=>{
 vi.useFakeTimers().setSystemTime(new Date('2026-12-09T06:30:00Z'));
 vi.stubEnv('CRON_SECRET','test');
 db=memoryTableClient({[snapshots]:['snapshot_date','ruler'],dq_freshness:['dataset']});
 dispatch.mockReset().mockResolvedValue({email:{ok:true},telegram:{ok:false,skipped:'not_configured'}});
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();});
it('rejects unauthorized requests before writing',async()=>{
 expect((await run('wrong')).status).toBe(401);
 expect(db.rows(snapshots)).toEqual([]);
 expect(dispatch).not.toHaveBeenCalled();
});
it('retains snapshots and records a failed attempt when delivery throws',async()=>{
 let written=0;
 dispatch.mockImplementation(()=>{written=db.rows(snapshots).length;throw new Error('private');});
 const res=await run();
 expect(res.status).toBe(200);
 expect(await res.json()).toMatchObject({sent:false});
 expect(written).toBe(6);
 expect(db.rows(snapshots)).toHaveLength(6);
 expect(db.rows('dq_freshness')).toMatchObject([{dataset:'dq.digest',consecutive_errors:1,last_ok_at:null}]);
});
it('persists the original incident date through day six and skips quiet days',async()=>{
 for(let day=9;day<=15;day++){
  vi.setSystemTime(new Date(Date.UTC(2026,11,day,6,30)));
  const response=await run();
  expect(await response.json()).toMatchObject({sent:[9,10,12,14,15].includes(day)});
 }
 const [row]=await db.select(snapshots,{ruler:'freshness',snapshot_date:'2026-12-15'});
 expect(row.detail).toMatchObject({unresolved_since:{'facts.us':'2026-12-09'}});
 expect(db.rows('dq_freshness')).toMatchObject([{dataset:'dq.digest',consecutive_errors:0,last_ok_at:'2026-12-15T06:30:00.000Z'}]);
});
it('treats a returned channel failure as a delivery error',async()=>{
 dispatch.mockResolvedValue({email:{ok:true},telegram:{ok:false,error_code:'telegram_delivery_failed'}});
 expect(await (await run()).json()).toMatchObject({sent:false});
 expect(db.rows('dq_freshness')[0]).toMatchObject({consecutive_errors:1});
});
it('runs every day at 06:30 UTC',()=>{
 const {crons}=JSON.parse(readFileSync('vercel.json','utf8'));
 expect(crons).toContainEqual({path:'/api/cron/dq-digest',schedule:'30 6 * * *'});
});
it('does not claim delivery with no configured channels',async()=>{
 dispatch.mockResolvedValue({email:{ok:false,skipped:'not_configured'},telegram:{ok:false,skipped:'not_configured'}});
 expect(await (await run()).json()).toMatchObject({ok:false,sent:false});
});
it('compares Monday readings to the previous Monday',async()=>{
 vi.setSystemTime(new Date('2026-12-14T06:30:00Z'));
 await db.insert(snapshots,{snapshot_date:'2026-12-07',ruler:'freshness',numerator:8,denominator:9,status:'fail'});
 await run();
 expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({checkName:'dq_daily',subject:expect.stringContaining('周报'),
  body:expect.stringContaining('⑤ 8/9 → 0/')}));
});
