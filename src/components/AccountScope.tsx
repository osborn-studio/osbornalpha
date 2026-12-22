'use client';

import { createContext, useContext, useLayoutEffect, type ReactNode } from 'react';
import { getBrowserSupabase } from '@/lib/supabase/client';
import { setAnalyticsOwner } from '@/lib/analytics/client';

const Owner = createContext<string | null>(null);
export const useAccountOwner = () => useContext(Owner);

// Only the server layout selects a workspace. Browser session changes invalidate
// the whole document, including in-flight callbacks and the router cache.
export function AccountScope({ ownerId, children }: { ownerId: string | null; children: ReactNode }) {
  useLayoutEffect(() => {
    setAnalyticsOwner(ownerId);
    return () => setAnalyticsOwner(null);
  }, [ownerId]);

  useLayoutEffect(() => ownerId ? observeAccount(ownerId) : undefined, [ownerId]);

  return <Owner.Provider key={ownerId} value={ownerId}>{children}</Owner.Provider>;
}

export function observeAccount(ownerId: string) {
  const { auth } = getBrowserSupabase();
  let active = true;
  const hide = () => { document.documentElement.style.visibility = 'hidden'; };
  hide();
  const verify = (id?: string) => {
    if (!active) return;
    if (id !== ownerId) {
      active = false;
      hide();
      window.location.reload();
    } else if (!document.hidden) {
      document.documentElement.style.visibility = '';
    }
  };
  const check = async () => {
    const { data } = await auth.getSession();
    verify(data.session?.user.id);
  };
  const { data: { subscription } } = auth.onAuthStateChange((_, session) => verify(session?.user.id));
  // Server callbacks can update cookies without a browser auth event.
  const cookies = window.cookieStore;
  cookies?.addEventListener('change', check);
  const timer = window.setInterval(check, 5000);
  window.addEventListener('focus', check);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', onVisibility);
  function onVisibility() {
    if (document.hidden) hide();
    else void check();
  }
  return () => {
    active = false;
    subscription.unsubscribe();
    cookies?.removeEventListener('change', check);
    window.clearInterval(timer);
    document.documentElement.style.visibility = '';
    window.removeEventListener('focus', check);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', check);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
