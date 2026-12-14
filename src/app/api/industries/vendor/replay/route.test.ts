import {it,expect,vi} from 'vitest';
import {GET} from './route';
const viewer=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/sources/audience',async orig=>({...await orig<typeof import('@/lib/sources/audience')>(),viewerLevel:viewer}));
vi.mock('@/lib/industry/vendor/page-deps',()=>({vendorPageDeps:()=>({})}));
vi.mock('@/lib/industry/vendor/page-read',()=>({vendorPageLicence:()=> 'public'}));
vi.mock('@/lib/industry/vendor/admin-read',()=>({readVendorAdmin:()=>({value:123})}));
it.each(['anon','signed_in','admin'])('requires source access for %s',async level=>{
 viewer.mockResolvedValue(level);
 expect((await GET(new Request('https://test/replay'))).status).toBe(level==='admin'?200:403);
});
