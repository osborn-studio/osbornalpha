import {callRpc,type TableClient} from '../../db/table-client';
import {materialize} from '../../facts/derive';
import type {FactsDb,Market} from '../../facts/types';
import {checkAdoptions,writeHook} from '../facts-resolver';
import {InvalidDisposition} from './rules';

interface Hook{id?:string;issuer:string;market:Market;at?:string}
export async function decideDisposition(client:TableClient,db:FactsDb,id:string,op:unknown,actor:string){
 if(!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)||(op!=='approve'&&op!=='revoke'))throw new InvalidDisposition();
 const inputs=op==='approve'?await callRpc(client,'dq_adoption_inputs',{p_rule_id:id}) as Parameters<typeof checkAdoptions>[1]:[];
 const checks=await checkAdoptions(db,inputs);
 const {hooks=[],...result}=await callRpc(client,'dq_decide_disposition',{p_rule_id:id,p_op:op,p_actor:actor,p_checks:checks}) as {hooks?:Hook[];rule_id:string};
 // As in single-item resolution, the derived cache refresh is post-commit. Coalesce by
 // issuer and fence hook completion on the pending timestamp persisted by the resolver.
 const failed=new Set<string>(),done=new Set<string>();
 for(const h of hooks){
  const key=h.issuer+':'+h.market;
  if(!done.has(key)){
   try{await materialize(db,h.issuer,h.market);}
   catch{failed.add(key);}
   done.add(key);
  }
  if(h.id){
   const at=new Date().toISOString();
   await writeHook(client,h.id,failed.has(key)?{stage:'materialize',state:'failed',at,message:'materialize_failed'}:{stage:'done',state:'done',at},h.at);
  }
 }
 return {...result,materialize_failed:[...failed]};
}
