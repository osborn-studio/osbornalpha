import {it,expect,vi} from 'vitest';
import {POST} from './route';
const viewer=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/sources/audience',async orig=>({...await orig<typeof import('@/lib/sources/audience')>(),viewerLevel:viewer}));
vi.mock('@/lib/analyst/store',()=>({withdrawRecommendation:async()=>({fill_price:45,price_source:'sina'})}));
it.each(['anon','signed_in','admin'])('projects withdrawn fill for %s',async level=>{
 viewer.mockResolvedValue(level);
 const response=await POST(new Request('https://test/withdraw',{method:'POST',body:'{}'}),{params:Promise.resolve({id:'9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b'})});
 expect('fill_price' in (await response.json()).recommendation).toBe(level==='admin');
});
