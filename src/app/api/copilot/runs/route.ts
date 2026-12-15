import type {SupabaseClient} from '@supabase/supabase-js';
import {getServerSupabase} from '@/lib/supabase/server';
import {isUuid} from '@/lib/portfolio/validate';

export const dynamic = 'force-dynamic';
const reply = (body:unknown,status=200) => Response.json(body,{status,headers:{'cache-control':'private, no-store'}});

async function runs() {
  const db = await getServerSupabase() as unknown as SupabaseClient;
  const {data:{user},error} = await db.auth.getUser();
  if (error || !user) return null;
  return {db,userId:user.id};
}

export async function GET(request:Request) {
  const session = await runs();
  if (!session) return reply({error:'unauthorized'},401);
  const offset = Number(new URL(request.url).searchParams.get('offset') ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0) return reply({error:'invalid_offset'},400);
  const {data,count,error} = await session.db.from('ai_runs')
    .select('id,created_at,question,ticker,method_id',{count:'exact'})
    .eq('user_id',session.userId).eq('origin','user')
    .order('created_at',{ascending:false}).order('id').range(offset,offset+9);
  if (error) return reply({error:'unavailable'},503);
  return reply({runs:data,count});
}

export async function DELETE(request:Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return reply({error:'forbidden'},403);
  const session = await runs();
  if (!session) return reply({error:'unauthorized'},401);
  const body = await request.json().catch(()=>null);
  const all = body?.all === true && body.id === undefined;
  if (!all && (!isUuid(body?.id) || body.all !== undefined)) return reply({error:'invalid_selection'},400);
  let query = session.db.from('ai_runs').delete().eq('user_id',session.userId).eq('origin','user');
  if (!all) query = query.eq('id',body.id);
  const {error} = await query;
  return error ? reply({error:'unavailable'},503) : reply({ok:true});
}
