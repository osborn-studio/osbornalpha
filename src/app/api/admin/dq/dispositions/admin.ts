import {RuleFailed} from '@/lib/dq/facts-resolver';
import {NextResponse} from 'next/server';
import {AdminForbidden,AdminUnauthenticated,requireAdminUser} from '@/lib/admin/auth';
import {TableError} from '@/lib/db/table-client';
import {InvalidDisposition} from '@/lib/dq/disposition/rules';
import {FactsDbError} from '@/lib/facts/types';

export async function adminRequest(body:(actor:string)=>Promise<unknown>){
 try{
  const user=await requireAdminUser();
  return NextResponse.json(await body(user.id),{headers:{'Cache-Control':'no-store'}});
 }catch(e){
  const fail=(status:number,error:string)=>NextResponse.json({error},{status});
  if(e instanceof AdminUnauthenticated)return fail(401,'authentication required');
  if(e instanceof AdminForbidden)return fail(403,'admin role required');
  if(e instanceof RuleFailed)return fail(400,'rule_failed');
  if(e instanceof InvalidDisposition||e instanceof SyntaxError)return fail(400,'invalid_disposition');
  const code=e instanceof TableError?e.message.split(': ').at(-1):e instanceof FactsDbError?e.code:null;
  if(code&&['invalid_choice','invalid_candidate','rule_failed'].includes(code))return fail(400,code);
  if(code&&['preview_drift','not_applicable','run_pending','use_dedicated_resolver','stale_evaluation','read_truncated','duplicate','conflict_exists','generation_moved','filing_not_found','scope_missing','lineage_changed','replay_required'].includes(code))return fail(409,code);
  if(e instanceof TableError&&e.code==='23505')return fail(409,'open_key_conflict');
  return fail(500,'disposition unavailable');
 }
}
