'use client';

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { parseCookieHeader, stringFromBase64URL } from '@supabase/ssr';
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

  const [retry, setRetry] = useState<Retry | null>(null);
  useLayoutEffect(() => {
    if (!ownerId) return;
    return observeAccount(ownerId, action => setRetry(() => action));
  }, [ownerId]);

  return <Owner.Provider key={ownerId} value={ownerId}>
    {children}
    {ownerId && retry && <div role="status" style={{ visibility: 'visible' }}
      className="fixed inset-0 z-50 grid place-content-center gap-3 bg-white text-center text-black">
      正在确认登录状态，请检查网络连接。
      <button type="button" className="underline" onClick={retry}>重试</button>
    </div>}
  </Owner.Provider>;
}

type Retry = () => Promise<void>;

// Read the same project cookie as createBrowserClient without starting another
// refresh. This can only reveal the existing server-selected workspace.
function matchesLocalSession(ownerId: string) {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!);
    const key = `sb-${url.hostname.split('.')[0]}-auth-token`;
    const cookies = new Map(parseCookieHeader(document.cookie).map(({ name, value }) => [name, value]));
    let raw = cookies.get(key) || '';
    if (!raw) {
      for (let i = 0; cookies.has(`${key}.${i}`); i++) raw += cookies.get(`${key}.${i}`);
    }
    if (!raw) return false;
    const session = JSON.parse(raw.startsWith('base64-') ? stringFromBase64URL(raw.slice(7)) : raw);
    return session?.user?.id === ownerId && !!session.access_token && !!session.refresh_token;
  } catch {
    return false;
  }
}

export function observeAccount(ownerId: string, showRetry: (action: Retry | null) => void) {
  const { auth } = getBrowserSupabase();
  let active = true;
  const hide = () => { document.documentElement.style.visibility = 'hidden'; };
  let checking = false;
  let recheck = false;
  let revision = 0;
  const verify = (id?: string) => {
    if (!active) return;
    revision++;
    showRetry(null);
    if (id !== ownerId) {
      active = false;
      hide();
      window.location.reload();
    } else if (!document.hidden) {
      document.documentElement.style.visibility = '';
    }
  };
  function duringRefresh() {
    if (!active) return;
    if (matchesLocalSession(ownerId)) {
      showRetry(null);
      if (!document.hidden) document.documentElement.style.visibility = '';
    } else {
      hide();
      showRetry(check);
    }
  }
  async function check() {
    if (!active) return;
    duringRefresh();
    if (checking) return;
    checking = true;
    const started = revision;
    try {
      const { data, error } = await auth.getSession();
      if (started !== revision) return;
      if (error) duringRefresh();
      else verify(data.session?.user.id);
    } catch {
      if (started === revision) duringRefresh();
    } finally {
      checking = false;
      if (recheck) {
        recheck = false;
        void check();
      }
    }
  }
  duringRefresh();
  const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' && !session) {
      // Leave the auth callback before asking the client for its session.
      queueMicrotask(check);
    } else verify(session?.user.id);
  });
  // Server callbacks can update cookies without a browser auth event.
  function onCookieChange() {
    revision++;
    recheck = checking;
    void check();
  }
  const cookies = window.cookieStore;
  cookies?.addEventListener('change', onCookieChange);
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
    showRetry(null);
    subscription.unsubscribe();
    cookies?.removeEventListener('change', onCookieChange);
    window.clearInterval(timer);
    document.documentElement.style.visibility = '';
    window.removeEventListener('focus', check);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', check);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
