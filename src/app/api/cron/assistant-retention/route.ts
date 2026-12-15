import type {SupabaseClient} from '@supabase/supabase-js';
import {authorizedCronRequest} from '@/lib/observability/cron-auth';
import {getAdminSupabase} from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request:Request) {
  if (!authorizedCronRequest(request.headers.get('authorization'),process.env.CRON_SECRET)) {
    return Response.json({error:'unauthorized'},{status:401});
  }
  if (process.env.ASSISTANT_RETENTION_ENABLED !== 'true') return new Response(null,{status:204});
  const db = getAdminSupabase() as unknown as SupabaseClient;
  const {data,error} = await db.rpc('expire_assistant_runs');
  return error ? Response.json({error:'retention_failed'},{status:503}) : Response.json({removed:data});
}
