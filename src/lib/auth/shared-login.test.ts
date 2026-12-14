import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sharedLoginConfig, sharedLoginTargetAllowed } from './shared-login';

const ownerId = '11111111-2222-4333-8444-555555555555';
const token = 'k'.repeat(48);

describe('sharedLoginConfig', () => {
  const now = new Date('2026-02-01T00:00:00Z');

  beforeEach(() => {
    vi.stubEnv('FEISHU_SHARED_LOGIN_TOKEN', token);
    vi.stubEnv('FEISHU_SIMULATION_INGEST_TOKEN', 'i'.repeat(40));
    vi.stubEnv('FEISHU_SIMULATION_OWNER_ID', ownerId);
    vi.stubEnv('FEISHU_SIMULATION_ANALYSTS', '{}');
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    'invalid', '2026-02-02', '2026-02-02T12:00:00', '2026-02-29T00:00:00Z',
    '2026-02-01T00:00:00Z', '2026-03-03T00:00:00.001Z',
  ])('disables the link for expiry %s', (expiry) => {
    vi.stubEnv('FEISHU_SHARED_LOGIN_EXPIRES_AT', expiry);
    expect(sharedLoginConfig(now)).toBeNull();
  });

  it.each(['2026-03-03T00:00:00Z', '2026-03-03T08:00:00+08:00'])('accepts the 30-day limit at %s', (expiry) => {
    vi.stubEnv('FEISHU_SHARED_LOGIN_EXPIRES_AT', expiry);
    expect(sharedLoginConfig(now)).toEqual({ token, ownerId });
  });
});

describe('sharedLoginTargetAllowed', () => {
  const maybeSingle = vi.fn();
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const admin = { from } as unknown as Parameters<typeof sharedLoginTargetAllowed>[0];

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('reads the bound profile and allows the user role', async () => {
    maybeSingle.mockResolvedValue({ data: { role: 'user' }, error: null });
    expect(await sharedLoginTargetAllowed(admin, ownerId)).toBe(true);
    expect(from).toHaveBeenCalledWith('profiles');
    expect(select).toHaveBeenCalledWith('role');
    expect(eq).toHaveBeenCalledWith('id', ownerId);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each(['admin', 'User', 'user ', null])('refuses role %j', async (role) => {
    maybeSingle.mockResolvedValue({ data: { role }, error: null });
    expect(await sharedLoginTargetAllowed(admin, ownerId)).toBe(false);
  });

  it('refuses a failed query even with a user row', async () => {
    maybeSingle.mockResolvedValue({ data: { role: 'user' }, error: new Error('failed') });
    expect(await sharedLoginTargetAllowed(admin, ownerId)).toBe(false);
  });

  it('refuses a rejected lookup and logs only the reason code', async () => {
    maybeSingle.mockRejectedValue(new Error('failed'));
    expect(await sharedLoginTargetAllowed(admin, ownerId)).toBe(false);
    expect(vi.mocked(console.warn).mock.calls).toEqual([['shared login refused', { code: 'target_role_unavailable' }]]);
  });
});
