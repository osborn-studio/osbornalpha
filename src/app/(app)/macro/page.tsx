// /macro — macro workbench (spec §3.1, §3.2). Server component: reads the judgment flag server-side and builds
// correlation options from the catalog; data loads client-side from /api/macro/*.
import { MacroWorkbench, type WorkbenchTab } from '@/components/macro/MacroWorkbench';
import { correlationOptions } from '@/lib/macro/workbench-options';
import { macroJudgmentsEnabled } from '@/lib/macro/flags';
import { FirstRunGuide } from '@/components/onboarding/FirstRunGuide';
import { getServerSupabase, serverIsSupabaseConfigured } from '@/lib/supabase/server';
import type { Profile } from '@/lib/supabase/database.types';
// MACRO-P3
import { strategyEnabled } from '@/lib/macro/strategy/flags';
// /MACRO-P3

// Auth-gated server component — must render dynamically per request.
export const dynamic = 'force-dynamic';
const TABS: readonly WorkbenchTab[] = ['overview', 'indicators', 'correlation', 'methodology'];

async function readOnboardingProfile() {
  if (!serverIsSupabaseConfigured()) return null;
  const supabase = await getServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('onboarding_dismissed_at')
    .eq('id', user.id)
    .maybeSingle<Pick<Profile, 'onboarding_dismissed_at'>>();
  return error ? null : data;
}

export default async function MacroPage({ searchParams }: { searchParams: Promise<{ region?: string; tab?: string }> }) {
  const [sp, profile] = await Promise.all([searchParams, readOnboardingProfile()]);
  const region = sp.region === 'CN' ? 'CN' : 'US';
  const tab = TABS.find((x) => x === sp.tab) ?? 'overview';
  const judgmentsEnabled = macroJudgmentsEnabled();
  // MACRO-P3
  const strategyOn = strategyEnabled();
  // /MACRO-P3
  return (
    <>
      {profile && <FirstRunGuide key={profile.onboarding_dismissed_at} dismissedAt={profile.onboarding_dismissed_at} />}
      <MacroWorkbench initialRegion={region} initialTab={tab} judgmentsEnabled={judgmentsEnabled} options={correlationOptions()} strategyEnabled={strategyOn} />
    </>
  );
}
