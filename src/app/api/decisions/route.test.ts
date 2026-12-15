import {it,expect,vi,beforeEach} from 'vitest';
import {POST} from './route';
import {TOOLS_BY_NAME} from '@/lib/agent/tools';

const db = vi.hoisted(()=>({insert:vi.fn(),read:vi.fn()}));
vi.mock('@/lib/supabase/server',()=>({getServerSupabase:async()=>({
  auth:{getUser:async()=>({data:{user:{id:'viewer'}}})},
  from:(table:string)=>{
    const query = {
      select:()=>query,eq:()=>query,gt:()=>query,maybeSingle:db.read,
      insert:(row:unknown)=>{db.insert(table,row);return query;},
      single:async()=>({data:{id:'decision'}}),
    };
    return query;
  },
})}));

const draft = {ticker:'TEST',market:'US',action:'hold',thesis:'synthetic',source_type:'copilot',
  source_ref:{run_id:'11111111-1111-4111-8111-111111111111',confirmation:'22222222-2222-4222-8222-222222222222'}};
const post = (confirmed:boolean,origin='https://example.test') => POST(new Request('https://example.test/api/decisions',{
  method:'POST',headers:{origin},body:JSON.stringify({...draft,confirmed}),
}));
beforeEach(()=>{vi.clearAllMocks();db.read.mockResolvedValue({data:{id:draft.source_ref.run_id}});});
it('never writes from the model even if it supplies a confirmation',async()=>{
  const response = await TOOLS_BY_NAME.record_decision.handler({...draft,confirmed:true},{origin:'https://example.test'});
  expect(db.insert).not.toHaveBeenCalled();
  expect(response).toMatchObject({status:'pending_confirmation',draft:{ticker:'TEST',action:'hold'}});
});
it('requires explicit same-origin confirmation and a recent owned run',async()=>{
  expect((await post(false)).status).toBe(403);
  expect((await post(true,'https://other.test')).status).toBe(403);
  db.read.mockResolvedValueOnce({data:null});
  expect((await post(true)).status).toBe(410);
  expect(db.insert).not.toHaveBeenCalled();
  expect((await post(true)).status).toBe(201);
  expect(db.insert).toHaveBeenCalledOnce();
});
