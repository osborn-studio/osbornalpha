import { mutationGuard } from '@/lib/company/tracking-route';
import { getAdminSupabase } from '@/lib/supabase/admin';
import { getServerSupabase, serverIsSupabaseConfigured } from '@/lib/supabase/server';
import type { OnboardingProfile } from '@/lib/onboarding/profile';

export async function POST(request: Request) {
  const guard = mutationGuard(request, { requireJson: false });
  if (guard) return guard;

  if (!serverIsSupabaseConfigured()) return Response.json({ error: 'unavailable' }, { status: 503 });

  const supabase = await getServerSupabase();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return Response.json({ error: 'unauthorized' }, { status: 401 });

  // As in self-service checkout, only the session supplies the profile ID.
  // The authenticated role can update display_name but not this column.
  try {
    const values: OnboardingProfile = {
      onboarding_dismissed_at: new Date().toISOString(),
    };
    const { error } = await getAdminSupabase()
      .from('profiles')
      .update(values as never)
      .eq('id', user.id)
      .is('onboarding_dismissed_at', null);
    if (error) return Response.json({ error: 'dismiss_failed' }, { status: 500 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'dismiss_failed' }, { status: 500 });
  }
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}

export {
  methodNotAllowed as GET, methodNotAllowed as HEAD, methodNotAllowed as OPTIONS,
  methodNotAllowed as PUT, methodNotAllowed as PATCH, methodNotAllowed as DELETE,
};
