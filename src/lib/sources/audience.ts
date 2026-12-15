import {mfaError} from '@/lib/admin/mfa';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServerSupabase } from '@/lib/supabase/server';
import { sourceByName, type DataDomain } from './catalog';

export type ViewerLevel = 'anon' | 'signed_in' | 'admin';

export function mayServe(sourceId: string, domain: DataDomain | undefined, viewer: ViewerLevel): boolean {
  const source = sourceByName(sourceId);
  if (!source) return false;

  const capability = source.capabilities.find(cap => cap.domain === domain && cap.audience !== undefined);
  const audience = capability?.audience ?? source.audience;
  return audience === 'public' || viewer === 'admin' || (audience === 'signed_in' && viewer === 'signed_in');
}

export async function viewerLevel(verified?: { session: SupabaseClient; userId: string; user?: import("@supabase/supabase-js").User }): Promise<ViewerLevel> {
  let fallback: ViewerLevel = 'anon';
  try {
    const sb = verified?.session ?? await getServerSupabase() as unknown as SupabaseClient;
    let userId = verified?.userId;
    let viewer = verified?.user;
    if (!verified) {
      const { data: { user }, error } = await sb.auth.getUser();
      if (error || !user) return 'anon';
      viewer = user;
      userId = user.id;
    }
    if (!userId) return 'anon';
    fallback = 'signed_in';
    const { data: profile, error: profileError } = await sb
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle<{ role: string | null }>();
    if (profileError || profile?.role !== 'admin') return 'signed_in';
    if (!viewer) {
      const {data, error} = await sb.auth.getUser();
      if (error || data.user?.id !== userId) return 'signed_in';
      viewer = data.user;
    }
    if (viewer.id !== userId) return 'signed_in';
    return await mfaError(sb.auth, viewer) ? 'signed_in' : 'admin';
  } catch {
    return fallback;
  }
}

export function guardSource(sourceId: string, domain: DataDomain | undefined, viewer: ViewerLevel): Response | null {
  return mayServe(sourceId, domain, viewer) ? null
    : Response.json({ error: 'source_restricted' }, { status: 403 });
}

export function filterAllowedSources<T extends string>(sourceIds: readonly T[], domain: DataDomain, viewer: ViewerLevel): T[] {
  return sourceIds.filter(sourceId => mayServe(sourceId, domain, viewer));
}
