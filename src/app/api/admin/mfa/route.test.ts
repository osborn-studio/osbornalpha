import {afterEach,expect,it,vi} from 'vitest';
import {POST} from './route';

const actor = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const remove = vi.fn(async () => ({error:null}));
const role = vi.fn(async () => ({data:{role:'admin'},error:null}));
vi.mock('@/lib/admin/auth',()=>({requireAdminUser:async()=>({id:actor})}));
vi.mock('@/lib/supabase/admin',()=>({getAdminSupabase:()=>({
  from:()=>({select:()=>({eq:()=>({maybeSingle:role})})}),
  auth:{admin:{mfa:{listFactors:async()=>({data:{factors:[{id:'device',factor_type:'totp'}]}}),deleteFactor:remove}}},
})}));
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
function reset(userId:string,origin='https://example.test') {
  return POST(new Request('https://example.test/api/admin/mfa',{method:'POST',headers:{origin},body:JSON.stringify({userId})}));
}
it('excludes cross-site, self, ordinary and shared accounts on either side',async()=>{
  expect((await reset(other,'https://other.test')).status).toBe(403);
  expect((await reset(actor)).status).toBe(403);
  role.mockResolvedValueOnce({data:{role:'user'},error:null});
  expect((await reset(other)).status).toBe(403);
  for (const id of [actor,other]) {
    vi.stubEnv('FEISHU_SIMULATION_OWNER_ID',id);
    expect((await reset(other)).status).toBe(403);
  }
  expect(remove).not.toHaveBeenCalled();
});
it('removes only server-listed devices of another administrator',async()=>{
  expect((await reset(other)).status).toBe(200);
  expect(remove).toHaveBeenCalledWith({userId:other,id:'device'});
});
