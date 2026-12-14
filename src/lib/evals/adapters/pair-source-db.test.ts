import {expect,it} from 'vitest';
import {memoryTableClient} from '../../db/memory-table-client';
import {runDualSource} from '../kinds/dual-source';
import {pairSourceDb} from './pair-source-db';

it('reads only the requested pair’s latest cycle and re-compares at 0.005',async()=>{
 const t=memoryTableClient(),pair='us.companyfacts_vs_ixbrl';
 for(const [id,cycle_id,outcome] of [['1','z','compared'],['2','a','compared'],['3','a','left_unlinked'],['4','b','compared']]){
  await t.insert('dq_reconciliations',{id,pair:id==='4'?'other':pair,cycle_id,created_at:'2026-12-0'+id,issuer_id:'fixture',
   natural_key:`0000012345:fixture:metric${id}::2025-12-31:USD`,left_value:'100',right_value:'100.4',passed:false,outcome,detail:{}});
 }
 const source=pairSourceDb(t);
 const {rows}=await source.observations(pair);
 expect(rows.map(r=>r.key.concept)).toEqual(['metric2','metric3']);
 expect((await runDualSource(source,pair)).cases.map(c=>c.outcome)).toEqual([{result:'pass'},{result:'read_error',reason:'filing_not_linked'}]);
});
