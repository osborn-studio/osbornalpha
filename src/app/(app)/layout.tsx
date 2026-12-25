import { AccountScope } from '@/components/AccountScope';
import { RightsProvider } from '@/components/DataRights';
import { displayRights } from '@/lib/sources/display';
import { viewerLevel, type ViewerLevel } from '@/lib/sources/audience';
import type { SupabaseClient } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';
import { trackRecordEnabled } from '@/lib/judgments/track-record/flag';
import { TrackRecordProvider } from '@/components/track-record/TrackRecordProvider';
import { TopBar } from '@/components/TopBar';
import { ResearchChain } from '@/components/research-ui/ResearchChain';
// FOREIGN ↓ Chain availability from the cached public settings flag.
import {DEFAULT_CHAIN_AVAILABILITY} from '@/components/research-ui/chain';
import {readForeignPublicEnabled} from '@/lib/broker-research/public-flag';
// FOREIGN ↑
// TOPICS ↓ chain step 05 follows the cached public switch
import {readTopicsPublicEnabled} from '@/lib/topics/public-flag';
// TOPICS ↑
import { TabBar } from '@/components/TabBar';
import { CopilotFab } from '@/components/CopilotFab';
import { TimezoneProvider } from '@/components/TimezoneProvider';
import { FirstLoginTracker } from '@/components/FirstLoginTracker';
import { getServerSupabase, serverIsSupabaseConfigured } from '@/lib/supabase/server';

// Protected route group. Unauthenticated users are kept out (middleware redirects
// first; this server-side guard is the backup so a bypassed middleware can't leak
// the product). When Supabase is unconfigured (local dev), allow through so the
// app still runs without env vars.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let viewer: ViewerLevel = 'anon';
  let shared = false;
  let ownerId: string | null = null;
  if (serverIsSupabaseConfigured()) {
    const sb = await getServerSupabase();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) redirect('/login');
    ownerId = user.id;
    shared = user.id.toLowerCase() === process.env.FEISHU_SIMULATION_OWNER_ID?.toLowerCase();
    viewer = await viewerLevel({ session: sb as unknown as SupabaseClient, userId: user.id, user });
  }
  // TOPICS ↓
  const availability = {...DEFAULT_CHAIN_AVAILABILITY, foreign: await readForeignPublicEnabled(), topic: await readTopicsPublicEnabled()};
  // TOPICS ↑
  return (
    <RightsProvider value={displayRights(viewer)}>
      <AccountScope ownerId={ownerId}>
        <TimezoneProvider>
          <FirstLoginTracker />
          {/* // FOREIGN ↓ */}
          <TopBar shared={shared} />
          <ResearchChain availability={availability} />
          {/* // FOREIGN ↑ */}
          <TrackRecordProvider enabled={trackRecordEnabled()}>
            <main className="mx-auto w-full max-w-[1600px] p-3 lg:p-4">{children}</main>
          </TrackRecordProvider>
          <TabBar />
          <CopilotFab />
        </TimezoneProvider>
      </AccountScope>
    </RightsProvider>
  );
}
