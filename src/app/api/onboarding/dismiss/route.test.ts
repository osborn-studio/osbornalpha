import { beforeEach, expect, it, vi } from 'vitest';
import type { OnboardingProfile } from '@/lib/onboarding/profile';
import * as route from './route';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  admin: vi.fn(),
  from: vi.fn(),
  update: vi.fn<(values: OnboardingProfile) => unknown>(),
  eq: vi.fn(),
  is: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  serverIsSupabaseConfigured: () => true,
  getServerSupabase: async () => ({ auth: { getUser: mocks.getUser } }),
}));
vi.mock('@/lib/supabase/admin', () => ({ getAdminSupabase: mocks.admin }));

const origin = 'https://alpha.example';
const request = (requestOrigin?: string) => new Request(`${origin}/api/onboarding/dismiss`, {
  method: 'POST',
  headers: requestOrigin === undefined ? undefined : { Origin: requestOrigin },
  body: JSON.stringify({ userId: 'another-user' }),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'caller' } } });
  mocks.admin.mockReturnValue({ from: mocks.from });
  mocks.from.mockReturnValue({ update: mocks.update });
  mocks.update.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ is: mocks.is });
  mocks.is.mockResolvedValue({ error: null });
});

it('requires a session before opening a writable client', async () => {
  mocks.getUser.mockResolvedValue({ data: { user: null } });
  expect((await route.POST(request())).status).toBe(401);
  expect(mocks.admin).not.toHaveBeenCalled();
});

it('sets the current time only on the caller’s still-undismissed profile for a same-origin POST', async () => {
  const before = Date.now();
  const res = await route.POST(request(origin));

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
  expect(mocks.from).toHaveBeenCalledExactlyOnceWith('profiles');
  expect(mocks.eq).toHaveBeenCalledExactlyOnceWith('id', 'caller');
  expect(mocks.is).toHaveBeenCalledExactlyOnceWith('onboarding_dismissed_at', null);
  const [values] = mocks.update.mock.calls[0];
  expect(Object.keys(values)).toEqual(['onboarding_dismissed_at']);
  expect(Date.parse(values.onboarding_dismissed_at ?? '')).toBeGreaterThanOrEqual(before);
  expect(Date.parse(values.onboarding_dismissed_at ?? '')).toBeLessThanOrEqual(Date.now());
});

it('rejects a cross-origin POST before opening a writable client', async () => {
  const res = await route.POST(request('https://foreign.example'));

  expect(res.status).toBe(403);
  expect(mocks.admin).not.toHaveBeenCalled();
});

it('allows a POST with no Origin header', async () => {
  const res = await route.POST(request());

  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

it('does not change the timestamp on repeated calls', async () => {
  let timestamp: string | null = null;
  mocks.is.mockImplementation(async (column, value) => {
    if (column === 'onboarding_dismissed_at' && timestamp === value) {
      timestamp = mocks.update.mock.lastCall![0].onboarding_dismissed_at;
    }
    return { error: null };
  });
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'));
    await route.POST(request());
    vi.setSystemTime(new Date('2026-12-22T12:00:00Z'));
    expect(await (await route.POST(request())).json()).toEqual({ ok: true });
    expect(timestamp).toBe('2026-12-21T12:00:00.000Z');
  } finally {
    vi.useRealTimers();
  }
});

it('does not report success if the write fails', async () => {
  mocks.is.mockResolvedValue({ error: { code: '42501' } });
  expect((await route.POST(request())).ok).toBe(false);
});

it.each(['GET', 'HEAD', 'OPTIONS', 'PUT', 'PATCH', 'DELETE'] as const)('rejects %s with 405', async method => {
  const res = await route[method]();
  expect(res.status).toBe(405);
  expect(res.headers.get('Allow')).toBe('POST');
  expect(mocks.getUser).not.toHaveBeenCalled();
});
