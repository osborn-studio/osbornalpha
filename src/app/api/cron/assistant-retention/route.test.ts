import {afterEach,expect,it,vi} from 'vitest';
import {GET} from './route';

const rpc = vi.fn(async()=>({data:2,error:null}));
vi.mock('@/lib/supabase/admin',()=>({getAdminSupabase:()=>({rpc})}));
afterEach(()=>{ vi.unstubAllEnvs(); vi.clearAllMocks(); });
it('requires both cron authentication and owner activation',async()=>{
  const value = crypto.randomUUID();
  const get = () => GET(new Request('https://example.test',{headers:{authorization:'Bearer '+value}}));
  vi.stubEnv('CRON_SECRET','');
  expect((await get()).status).toBe(401);
  vi.stubEnv('CRON_SECRET',value);
  vi.stubEnv('ASSISTANT_RETENTION_ENABLED','');
  expect((await get()).status).toBe(204);
  expect(rpc).not.toHaveBeenCalled();
  vi.stubEnv('ASSISTANT_RETENTION_ENABLED','true');
  expect(await (await get()).json()).toEqual({removed:2});
  expect(rpc).toHaveBeenCalledWith('expire_assistant_runs');
});
