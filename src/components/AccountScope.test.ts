import { afterEach, expect, it, vi } from 'vitest';
import { stringToBase64URL } from '@supabase/ssr';
import { observeAccount } from './AccountScope';

const auth = vi.hoisted(() => ({ onAuthStateChange: vi.fn(), getSession: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ getBrowserSupabase: () => ({ auth }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

function mount(cookie = '') {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.invalid');
  const pending = vi.fn();
  const reload = vi.fn();
  const unsubscribe = vi.fn();
  const cookieStore = new EventTarget();
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    location: { reload }, cookieStore, setInterval: vi.fn(), clearInterval: vi.fn(),
  }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { cookie, documentElement: { style: {} } }));
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
  const cleanup = observeAccount('a', pending);
  const event = auth.onAuthStateChange.mock.calls[0][0];
  return { pending, reload, unsubscribe, cleanup, event, cookieStore };
}

it.each([null, { user: { id: 'b' } }])('revalidates the layout on session transitions (%j)', session => {
  const { event, reload, cleanup, unsubscribe } = mount();
  expect(document.documentElement.style.visibility).toBe('hidden');
  event('INITIAL_SESSION', { user: { id: 'a' } });
  expect(document.documentElement.style.visibility).toBe('');
  event(session ? 'SIGNED_IN' : 'SIGNED_OUT', session);
  expect(document.documentElement.style.visibility).toBe('hidden');
  expect(reload).toHaveBeenCalledTimes(1);
  cleanup();
  expect(unsubscribe).toHaveBeenCalled();
});

it('rechecks cookies from other tabs and keeps late checks inactive', async () => {
  const { event, cookieStore, reload, cleanup } = mount();
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'b' } } } });
  cookieStore.dispatchEvent(new Event('change'));
  await Promise.resolve();
  expect(reload).toHaveBeenCalledOnce();
  event('TOKEN_REFRESHED', { user: { id: 'a' } });
  expect(document.documentElement.style.visibility).toBe('hidden');
  cleanup();
});

const same = { user: { id: 'a' }, access_token: 'sample', refresh_token: 'sample', expires_at: 1 };
const encoded = 'base64-' + stringToBase64URL(JSON.stringify(same));
const local = `sb-example-auth-token.0=${encoded.slice(0, 20)}; sb-example-auth-token.1=${encoded.slice(20)}`;
const transient = { data: { session: null }, error: new Error('offline') };

it('keeps the local workspace through a retryable refresh and detects a later switch', async () => {
  const { reload, cleanup, cookieStore } = mount(local);
  auth.getSession.mockResolvedValueOnce(transient)
    .mockResolvedValueOnce({ data: { session: same } })
    .mockResolvedValueOnce({ data: { session: { user: { id: 'b' } } } });
  for (const type of ['pageshow', 'focus']) {
    window.dispatchEvent(new Event(type));
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
    expect(document.documentElement.style.visibility).toBe('');
  }
  cookieStore.dispatchEvent(new Event('change'));
  await Promise.resolve();
  expect(reload).toHaveBeenCalledOnce();
  cleanup();
});

it('offers retry after an exception without exposing an unknown workspace', async () => {
  const { pending, reload, cleanup } = mount('sb-example-auth-token=invalid');
  auth.getSession.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ data: { session: same } });
  window.dispatchEvent(new Event('pageshow'));
  await Promise.resolve();
  expect(reload).not.toHaveBeenCalled();
  expect(document.documentElement.style.visibility).toBe('hidden');
  const retry = pending.mock.lastCall?.[0];
  expect(retry).toBeTypeOf('function');
  await retry();
  expect(document.documentElement.style.visibility).toBe('');
  expect(pending).toHaveBeenLastCalledWith(null);
  cleanup();
});

it('does not treat an empty initial event as sign-out during refresh', async () => {
  const { event, reload, cleanup } = mount(local);
  auth.getSession.mockResolvedValue(transient);
  event('INITIAL_SESSION', null);
  await Promise.resolve();
  expect(reload).not.toHaveBeenCalled();
  expect(document.documentElement.style.visibility).toBe('');
  cleanup();
});

it.each([local, ''])('shows the local workspace or retry while refresh is pending %#', cookie => {
  const { pending, cleanup } = mount(cookie);
  auth.getSession.mockReturnValue(new Promise(() => {}));
  window.dispatchEvent(new Event('pageshow'));
  if (cookie) expect(document.documentElement.style.visibility).toBe('');
  else expect(pending.mock.lastCall?.[0]).toBeTypeOf('function');
  cleanup();
});

it('discards a slow same-account result when another tab changes the cookie', async () => {
  const { cookieStore, reload, cleanup } = mount(local);
  const slow = Promise.withResolvers<unknown>();
  auth.getSession.mockReturnValueOnce(slow.promise).mockResolvedValueOnce({ data: { session: null } });
  window.dispatchEvent(new Event('focus'));
  document.cookie = '';
  cookieStore.dispatchEvent(new Event('change'));
  slow.resolve({ data: { session: same } });
  await slow.promise;
  expect(document.documentElement.style.visibility).toBe('hidden');
  await Promise.resolve();
  expect(reload).toHaveBeenCalledOnce();
  cleanup();
});
