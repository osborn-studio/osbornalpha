import {expect,it,vi} from 'vitest';
import {DELETE} from './route';
const eq = vi.fn().mockReturnThis();
const remove = vi.fn().mockReturnThis();
vi.mock('@/lib/supabase/server',()=>({getServerSupabase:async()=>({
  auth:{getUser:async()=>({data:{user:{id:'me'}}})},
  from:()=>({eq,delete:remove}),
})}));
it('never widens a malformed selection to delete all, and scopes every delete',async()=>{
  const send=(body:object,origin='https://example.test')=>DELETE(new Request('https://example.test/api/copilot/runs',{
    method:'DELETE',headers:{origin},body:JSON.stringify(body),
  }));
  const id = crypto.randomUUID();
  expect((await send({all:true},'https://other.test')).status).toBe(403);
  for (const body of [{},{id:'invalid'},{id,all:true}]) expect((await send(body)).status).toBe(400);
  expect(remove).not.toHaveBeenCalled();
  expect((await send({id,user_id:'another'})).status).toBe(200);
  expect((await send({all:true})).status).toBe(200);
  expect(eq.mock.calls).toEqual([['user_id','me'],['origin','user'],['id',id],['user_id','me'],['origin','user']]);
});
