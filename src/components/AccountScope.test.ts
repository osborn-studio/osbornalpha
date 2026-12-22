import { afterEach, expect, it, vi } from 'vitest';
import { observeAccount } from './AccountScope';

const auth = vi.hoisted(() => ({ onAuthStateChange: vi.fn(), getSession: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ getBrowserSupabase: () => ({ auth }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function mount() {
  const reload = vi.fn();
  const unsubscribe = vi.fn();
  const cookieStore = new EventTarget();
  vi.stubGlobal('window', Object.assign(new EventTarget(), {
    location: { reload }, cookieStore, setInterval: vi.fn(), clearInterval: vi.fn(),
  }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { documentElement: { style: {} } }));
  auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
  const cleanup = observeAccount('a');
  const event = auth.onAuthStateChange.mock.calls[0][0];
  return { reload, unsubscribe, cleanup, event, cookieStore };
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
