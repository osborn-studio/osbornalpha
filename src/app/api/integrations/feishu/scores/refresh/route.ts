import { NextResponse } from 'next/server';
import { refreshScoresFor } from '@/lib/analyst/score-store';
import { getFeishuAccountConfig, hasFeishuAccountToken } from '@/lib/feishu/integration-auth';
import { isUuid } from '@/lib/portfolio/validate';
import { getAdminSupabase } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const json = (body: object, status: number) =>
  NextResponse.json(body, { status, headers: { 'cache-control': 'private, no-store', vary: 'Authorization' } });

// The 刷新评分 refresh (POST /api/analyst/scores) for the group's simulation account, so the connector's
// report and replies read current scores without anyone opening the page. Same paging: pass
// afterTicker='' first, then each returned nextTicker until there is none.
export async function POST(request: Request) {
  if (process.env.FEISHU_SIMULATION_INGEST_ENABLED !== 'true') return json({ error: 'not_found' }, 404);
  const config = getFeishuAccountConfig();
  if (!config) return json({ error: 'integration_unavailable' }, 503);
  if (!hasFeishuAccountToken(request, config.token)) return json({ error: 'unauthorized' }, 401);
  const params = new URL(request.url).searchParams;
  const owner = params.get('owner');
  const after = params.getAll('afterTicker');
  if ([...params.keys()].some((key) => key !== 'owner' && key !== 'afterTicker') || params.getAll('owner').length !== 1
    || !isUuid(owner) || after.length > 1 || (after[0]?.length ?? 0) > 32) {
    return json({ error: 'invalid_scope' }, 400);
  }
  if (owner.toLowerCase() !== config.ownerId) return json({ error: 'owner_mismatch' }, 403);
  try {
    const db = getAdminSupabase((input, init) => fetch(input, { ...init, cache: 'no-store' }));
    return json(await refreshScoresFor(db as any, config.ownerId, after[0]), 200);
  } catch {
    return json({ error: 'refresh_unavailable' }, 503);
  }
}
