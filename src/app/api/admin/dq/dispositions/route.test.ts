import {expect,it,vi} from 'vitest';
import {AdminForbidden,requireAdminUser} from '@/lib/admin/auth';
import {getAdminSupabase} from '@/lib/supabase/admin';
import {GET,POST} from './route';
import {POST as decide} from './[rule_id]/route';

vi.mock('@/lib/admin/auth',async original=>({...await original<typeof import('@/lib/admin/auth')>(),requireAdminUser:vi.fn()}));
const {rpc,sign}=vi.hoisted(()=>({rpc:vi.fn(),sign:vi.fn()}));
vi.mock('@/lib/supabase/admin',()=>({getAdminSupabase:vi.fn(()=>({rpc,storage:{from:()=>({createSignedUrl:sign})}}))}));
const request=(body:unknown)=>new Request('https://example.invalid',{method:'POST',body:JSON.stringify(body)});
const ctx={params:Promise.resolve({rule_id:'10000000-0000-4000-8000-000000000001'})};
const rule={dataset:'facts.us',reason_code:'odd_duration',selector_id:'us_nonstandard_period',action:'accept',rationale:'reviewed'};
it('guards reads and both writes before touching service credentials',async()=>{
 vi.mocked(requireAdminUser).mockRejectedValue(new AdminForbidden());
 for(const res of [await GET(),await POST(request(rule)),await decide(request({op:'approve'}),ctx)])expect(res.status).toBe(403);
 expect(getAdminSupabase).not.toHaveBeenCalled();
});
it('rejects blank reasons and arbitrary selectors',async()=>{
 vi.mocked(requireAdminUser).mockResolvedValue({id:'admin'} as Awaited<ReturnType<typeof requireAdminUser>>);
 for(const patch of [{rationale:' \t'},{selector_id:'true'},{selector_id:'toString'}])expect((await POST(request({...rule,...patch}))).status).toBe(400);
 expect(rpc).not.toHaveBeenCalled();
});
it('creates a preview with the authenticated actor',async()=>{
 vi.mocked(requireAdminUser).mockResolvedValue({id:'admin'} as Awaited<ReturnType<typeof requireAdminUser>>);
 rpc.mockResolvedValueOnce({data:{preview_count:10},error:null});
 expect(await (await POST(request({...rule,created_by:'spoof'}))).json()).toMatchObject({preview_count:10});
 expect(rpc).toHaveBeenCalledWith('dq_preview_disposition',expect.objectContaining({p_actor:'admin'}));
});
it('reports drift without a separate approval write',async()=>{
 vi.mocked(requireAdminUser).mockResolvedValue({id:'admin'} as Awaited<ReturnType<typeof requireAdminUser>>);
 rpc.mockResolvedValueOnce({data:[],error:null}).mockResolvedValueOnce({error:{code:'P0001',message:'preview_drift'}});
 const response=await decide(request({op:'approve'}),ctx);
 expect(response.status).toBe(409);
 expect(await response.json()).toEqual({error:'preview_drift'});
 expect(rpc).toHaveBeenLastCalledWith('dq_decide_disposition',expect.objectContaining({p_actor:'admin',p_op:'approve'}));
});

it('signs private evidence only on an authenticated preview',async()=>{
 vi.mocked(requireAdminUser).mockResolvedValue({id:'admin'} as Awaited<ReturnType<typeof requireAdminUser>>);
 const path='invented/fixture.json';
 rpc.mockResolvedValueOnce({data:{samples:[{vendor_path:path}]},error:null});
 sign.mockResolvedValueOnce({data:{signedUrl:'https://example.invalid/original'}});
 const response=await POST(request({...rule,dataset:'vendor.fixture',reason_code:'parse_failed',selector_id:'vendor_key_later_succeeded'}));
 expect(await response.json()).toEqual({samples:[{original_url:'https://example.invalid/original'}]});
 expect(sign).toHaveBeenCalledWith(path,300);
});
it('revokes with the authenticated actor and skips adoption reads',async()=>{
 vi.mocked(requireAdminUser).mockResolvedValue({id:'reviewer'} as Awaited<ReturnType<typeof requireAdminUser>>);
 rpc.mockResolvedValueOnce({data:{reopened:10},error:null});
 const response=await decide(request({op:'revoke',actor:'spoof'}),ctx);
 expect(await response.json()).toMatchObject({reopened:10});
 expect(rpc).toHaveBeenLastCalledWith('dq_decide_disposition',expect.objectContaining({p_actor:'reviewer',p_op:'revoke'}));
});
