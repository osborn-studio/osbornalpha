import {supabaseTableClient} from '@/lib/db/table-client';
import {decideDisposition} from '@/lib/dq/disposition/apply';
import {supabaseFactsDb} from '@/lib/facts/db';
import {getAdminSupabase} from '@/lib/supabase/admin';
import {adminRequest} from '../admin';

export function POST(request:Request,context:{params:Promise<{rule_id:string}>}){
 return adminRequest(async actor=>{
  const {rule_id}=await context.params,body=await request.json(),admin=getAdminSupabase();
  return decideDisposition(supabaseTableClient(admin),supabaseFactsDb(admin),rule_id,body?.op,actor);
 });
}
