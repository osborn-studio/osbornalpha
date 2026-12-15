import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The auth boundary (service role + cookie client) is mocked; Request, URL and redirects are real.
const mocks = vi.hoisted(() => ({
  maybeSingle: vi.fn(), getUser: vi.fn(), verifyOtp: vi.fn(), insert: vi.fn(), getUserById: vi.fn(), generateLink: vi.fn(),
}));
vi.mock('@/lib/supabase/server', () => ({
  getServerSupabase: async () => ({
    auth: { getUser: mocks.getUser, verifyOtp: mocks.verifyOtp },
    from: () => ({ insert: mocks.insert }),
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({
  getAdminSupabase: () => ({
    auth: { admin: { getUserById: mocks.getUserById, generateLink: mocks.generateLink } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) }),
  }),
}));
import { GET, POST } from './route';

const origin = 'https://alpha.example';
const owner = '11111111-2222-4333-8444-555555555555';
const secret = 'k'.repeat(48);
const go = (token: string, next?: string) => {
  const url = new URL(`/auth/go/${token}`, origin);
  if (next !== undefined) url.searchParams.set('next', next);
  return GET(new Request(url), { params: Promise.resolve({ token }) });
};

describe('shared login link', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('FEISHU_SHARED_LOGIN_TOKEN', secret);
    vi.stubEnv('FEISHU_SHARED_LOGIN_EXPIRES_AT', new Date(Date.now() + 3_600_000).toISOString());
    vi.stubEnv('FEISHU_SIMULATION_INGEST_TOKEN', 'i'.repeat(40));
    vi.stubEnv('FEISHU_SIMULATION_OWNER_ID', owner);
    vi.stubEnv('FEISHU_SIMULATION_ANALYSTS', '{}');
    mocks.maybeSingle.mockResolvedValue({ data: { role: 'user' }, error: null });
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    mocks.getUserById.mockResolvedValue({ data: { user: { id: owner, email: 'sim@example.test' } }, error: null });
    mocks.generateLink.mockResolvedValue({ data: { properties: { hashed_token: 'hash-1' } }, error: null });
    mocks.verifyOtp.mockResolvedValue({ data: { user: { id: owner } }, error: null });
    mocks.insert.mockResolvedValue({ error: null });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('is off (404) without a configured secret, and never touches auth', async () => {
    vi.stubEnv('FEISHU_SHARED_LOGIN_TOKEN', '');
    const response = await go(secret);
    expect(response.status).toBe(404);
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it.each([undefined, -1, 31])('is off with expiry in %s days', async (days) => {
    vi.stubEnv('FEISHU_SHARED_LOGIN_EXPIRES_AT', days === undefined ? undefined : new Date(Date.now() + days * 86_400_000).toISOString());
    expect((await go(secret)).status).toBe(404);
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it.each(['wrong'.repeat(10), secret + 'x', secret.slice(1), 'short'])('rejects a wrong token %j with 404', async (token) => {
    const response = await go(token);
    expect(response.status).toBe(404);
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it.each([
    [{ data: { role: 'admin' }, error: null }, 'target_role_not_allowed'],
    [{ data: null, error: null }, 'target_role_unavailable'],
    [{ data: null, error: new Error('lookup failed') }, 'target_role_unavailable'],
  ] as const)('returns not found for profile result %j', async (result, code) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.maybeSingle.mockResolvedValue(result);
    const missing = await go('short');
    const response = await go(secret);
    expect(response.status).toBe(404);
    expect([...response.headers]).toEqual([...missing.headers]);
    expect(await response.text()).toBe(await missing.text());
    expect(mocks.generateLink).not.toHaveBeenCalled();
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(warn.mock.calls).toEqual([['shared login refused', { code }]]);
  });

  it('signs the browser into the bound simulation account and lands on /analyst', async () => {
    const response = await go(secret);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`${origin}/analyst`);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(mocks.maybeSingle).toHaveBeenCalledOnce();
    expect(mocks.getUserById).toHaveBeenCalledWith(owner);
    expect(mocks.generateLink).toHaveBeenCalledWith({ type: 'magiclink', email: 'sim@example.test' });
    expect(mocks.verifyOtp).toHaveBeenCalledWith({ type: 'email', token_hash: 'hash-1' });
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: owner, event_name: 'shared_login' }));
  });

  it('keeps an existing session of the same account without minting a new one', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: owner.toUpperCase() } } });
    const response = await go(secret, '/analyst/report');
    expect(response.headers.get('location')).toBe(`${origin}/analyst/report`);
    expect(mocks.maybeSingle).not.toHaveBeenCalled();
    expect(mocks.generateLink).not.toHaveBeenCalled();
  });

  it('switches a browser signed into another account', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'someone-else' } } });
    const response = await go(secret);
    expect(await response.text()).toContain('留在我的账户');
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
    const submit = (source:string) => POST(new Request(origin+'/auth/go/'+secret, {
      method:'POST', headers:{origin:source}, body:new URLSearchParams({choice:'switch'})
    }), {params:Promise.resolve({token:secret})});
    expect((await submit('https://other.example')).status).toBe(404);
    expect(mocks.verifyOtp).not.toHaveBeenCalled();
    expect((await submit(origin)).status).toBe(303);
    expect(mocks.verifyOtp).toHaveBeenCalledOnce();
  });

  it.each([['//evil.example', '/macro'], ['/api/private', '/macro'], ['/analyst/report/files/2026-11-27.xlsx', '/analyst/report/files/2026-11-27.xlsx']])(
    'only follows local application paths: next=%j', async (next, expected) => {
      const response = await go(secret, next);
      expect(response.headers.get('location')).toBe(`${origin}${expected}`);
    });

  it('sends the visitor to the login error page when the session cannot be minted', async () => {
    mocks.verifyOtp.mockResolvedValue({ data: { user: { id: 'other-user' } }, error: null });
    const response = await go(secret);
    expect(response.headers.get('location')).toBe(`${origin}/login?error=auth_failed`);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});
