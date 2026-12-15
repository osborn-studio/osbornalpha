import {requireAdminUser, AdminForbidden, AdminUnauthenticated} from '@/lib/admin/auth';
import {getAdminSupabase} from '@/lib/supabase/admin';
import {isUuid} from '@/lib/portfolio/validate';

export async function POST(request: Request) {
  const fail = (status: number, error = 'reset_denied') => Response.json({error}, {status});
  if (request.headers.get('origin') !== new URL(request.url).origin) return fail(403);
  try {
    const actor = await requireAdminUser();
    const target = (await request.json().catch(() => null))?.userId;
    if (!isUuid(target)) return fail(400);
    const userId = target.toLowerCase();
    const shared = process.env.FEISHU_SIMULATION_OWNER_ID?.toLowerCase();
    if (actor.id === userId || actor.id === shared || userId === shared) return fail(403);
    const admin = getAdminSupabase();
    const profile = await admin.from('profiles').select('role').eq('id', userId).maybeSingle<{role:string}>();
    if (profile.error || profile.data?.role !== 'admin') return fail(403);
    const {data,error} = await admin.auth.admin.mfa.listFactors({userId});
    if (error) return fail(503);
    const factors = data.factors.filter(f => f.factor_type === 'totp');
    if (!factors.length) return fail(404);
    for (const {id} of factors) {
      const result = await admin.auth.admin.mfa.deleteFactor({userId,id});
      if (result.error) return fail(503);
    }
    return Response.json({ok:true});
  } catch (e) {
    if (e instanceof AdminUnauthenticated) return fail(401);
    if (e instanceof AdminForbidden) return fail(403, e.message);
    return fail(503);
  }
}
