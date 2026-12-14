import {beforeEach,expect,it,vi} from 'vitest';
import {missing,type Resolver,type Resolved} from '@/lib/evidence/resolve';
import type {EvidenceRef} from '@/lib/evidence/ref';
import type {SourceDrawerPayload} from '@/lib/evidence/drawer';
import {GET} from './route';

const getUser=vi.hoisted(()=>vi.fn());
const resolve=vi.hoisted(()=>vi.fn<Resolver['resolve']>());
vi.mock('@/lib/supabase/server',()=>({getServerSupabase:async()=>({auth:{getUser}})}));
vi.mock('@/lib/evidence',()=>({productionResolver:()=>({resolve})}));

const ref:EvidenceRef={kind:'macro_observation',v:1,id:'12345678-1234-1234-1234-123456789012',as_of:'2026-01-01T00:00:00.000Z'};
const encoded=Buffer.from(JSON.stringify(ref)).toString('base64url');
const request=(query='ref='+encoded)=>GET(new Request('https://example.org/api/evidence/resolve?'+query));
const payload:SourceDrawerPayload={
 kind:ref.kind,identity:{id:ref.id,label:'Series'},
 source:{publisher:'Publisher',adapter:'api',url:'https://example.org',locator:'row 1',evidence_sha256:'hash'},
 times:{period:'2026',available_at:ref.as_of,ingested_at:ref.as_of},
 transform:{code_version:'v1',mapping_version:null,method_version:null},
 licence:{status:'public',note_key:'note'},attribution_key:'attribution',links:{module_href:'/macro'},
};
function answer(state:Resolved['state'],drawer:Resolved['drawer']){
 const result={...missing(ref,'reason'),state,drawer};
 resolve.mockResolvedValueOnce({resolved:[result],receipt:{errors:[{index:0,kind:ref.kind,message:'private detail'}]}});
 return result;
}
beforeEach(()=>{
 resolve.mockReset();
 getUser.mockResolvedValue({data:{user:{id:'admin'}},error:null});
});
it.each(['missing','withheld','not_served','unsupported','retracted'] as const)('returns only public fields for %s',async state=>{
 const {display,reason,drawer}=answer(state,state==='withheld'?{kind:ref.kind,identity:payload.identity,reason:'restricted'}:null);
 const response=await request();
 expect(response.status).toBe(200);
 expect(response.headers.get('Cache-Control')).toBe('private, no-store');
 expect(await response.json()).toEqual({state,reason,grade:null,drawer,display});
 expect(resolve).toHaveBeenCalledWith([ref],{audience:'public',now:expect.any(Date),locale:'zh'});
});
it.each([['row 1','value'],[null,'file']] as const)('grades ok with locator %s',async(locator,grade)=>{
 const {drawer,display,reason}=answer('ok',{...payload,source:{...payload.source,locator}});
 const response=await request('ref='+encoded+'&locale=en');
 expect(response.status).toBe(200);
 expect(await response.json()).toEqual({state:'ok',reason,grade,drawer,display});
 expect(resolve).toHaveBeenCalledWith([ref],{audience:'public',now:expect.any(Date),locale:'en'});
});
it('skips grading identity-only drawers',async()=>{
 answer('ok',{kind:ref.kind,identity:payload.identity,reason:'restricted'});
 expect(await (await request()).json()).toMatchObject({grade:null});
});
it.each(['','ref='+encoded+'!','ref=bm90anNvbg','ref=e30'])('rejects invalid ref %s',async query=>{
 const response=await request(query);
 expect(response.status).toBe(400);
 expect(await response.json()).toEqual({error:'invalid_ref'});
 expect(resolve).not.toHaveBeenCalled();
});
it('requires a session before parsing',async()=>{
 getUser.mockResolvedValueOnce({data:{user:null}});
 const response=await request('');
 expect(response.status).toBe(401);
 expect(await response.json()).toEqual({error:'unauthorized'});
 expect(resolve).not.toHaveBeenCalled();
});
