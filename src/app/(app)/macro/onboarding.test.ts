import { Children } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { OnboardingProfile } from '@/lib/onboarding/profile';
import MacroPage from './page';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}));
vi.mock('@/lib/sources/audience', async original => ({
  ...await original<typeof import('@/lib/sources/audience')>(), viewerLevel: async () => 'signed_in',
}));
vi.mock('@/lib/supabase/server', () => ({
  serverIsSupabaseConfigured: () => true,
  getServerSupabase: async () => ({ auth: { getUser: mocks.getUser }, from: mocks.from }),
}));
vi.mock('@/components/macro/MacroWorkbench', () => ({ MacroWorkbench: () => null }));
vi.mock('@/components/onboarding/FirstRunGuide', () => ({ FirstRunGuide: () => null }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'caller' } } });
  mocks.from.mockReturnValue({ select: mocks.select });
  mocks.select.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle });
});

it.each([null, '2026-12-21T12:00:00Z'])('passes the current profile timestamp (%s) ahead of the workbench', async dismissedAt => {
  const profile: OnboardingProfile = { onboarding_dismissed_at: dismissedAt };
  mocks.maybeSingle.mockResolvedValue({ data: profile });

  const page = await MacroPage({ searchParams: Promise.resolve({}) });
  const [guide, workbench] = Children.toArray(page.props.children);

  expect(mocks.from).toHaveBeenCalledExactlyOnceWith('profiles');
  expect(mocks.select).toHaveBeenCalledExactlyOnceWith('onboarding_dismissed_at');
  expect(mocks.eq).toHaveBeenCalledExactlyOnceWith('id', 'caller');
  expect(guide).toMatchObject({ props: { dismissedAt } });
  expect(workbench).toMatchObject({ props: { initialTab: 'overview' } });
});

it('does not mistake an unavailable profile for a new account', async () => {
  mocks.maybeSingle.mockResolvedValue({ data: null, error: { code: '42703' } });
  const page = await MacroPage({ searchParams: Promise.resolve({}) });
  expect(Children.toArray(page.props.children)).toEqual([expect.objectContaining({
    props: expect.objectContaining({ initialTab: 'overview' }),
  })]);
});
