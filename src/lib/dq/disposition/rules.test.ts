import {expect,it,vi} from 'vitest';
import {memoryTableClient} from '../../db/memory-table-client';
import {readRulers} from '../rulers';
import {draft,listDispositions} from './rules';

it('uses the aggregate RPC for both readers without fetching quarantine payloads',async()=>{
 const client=memoryTableClient(),select=vi.spyOn(client,'select'),rpc=vi.spyOn(client,'rpc');
 await client.insert('dq_quarantine',{dataset:'fixture',reason_code:'gap',status:'open',created_at:'2026-01-01',payload:{key:{issuer_id:'moon'}}});
 expect((await listDispositions(client)).reasons[0]).toMatchObject({open:1,issuers:1,approved:false});
 expect((await readRulers(client,new Date('2026-01-16'))).find(r=>r.ruler==='quarantine')?.value).toBe(1);
 expect(rpc.mock.calls.filter(([fn])=>fn==='dq_disposition_stats')).toHaveLength(2);
 expect(select.mock.calls.some(([table])=>table==='dq_quarantine')).toBe(false);
});
it('requires an explicit nonnegative adoption index',()=>{
 const rule={dataset:'facts.cn',reason_code:'ambiguous_value',action:'adopt_candidate',selector_id:'cn_update_flag_pair',rationale:'reviewed'};
 for(const candidate_index of [-1,undefined,0.5,'0'])expect(()=>draft({...rule,selector_params:{candidate_index}})).toThrow();
 expect(draft({...rule,selector_params:{candidate_index:0}}).selector_params).toEqual({candidate_index:0});
});
