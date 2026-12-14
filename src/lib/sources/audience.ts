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

export async function viewerLevel(verified?: { session: SupabaseClient; userId: string }): Promise<ViewerLevel> {
  let fallback: ViewerLevel = 'anon';
  try {
    const sb = verified?.session ?? await getServerSupabase() as unknown as SupabaseClient;
    let userId = verified?.userId;
    if (!verified) {
      const { data: { user }, error } = await sb.auth.getUser();
      if (error || !user) return 'anon';
      userId = user.id;
    }
    if (!userId) return 'anon';
    fallback = 'signed_in';
    const { data: profile, error: profileError } = await sb
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle<{ role: string | null }>();
    return !profileError && profile?.role === 'admin' ? 'admin' : 'signed_in';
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
