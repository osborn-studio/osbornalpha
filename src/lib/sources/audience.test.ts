import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getServerSupabase } from '@/lib/supabase/server';
import { filterAllowedSources, guardSource, mayServe, viewerLevel } from './audience';
import * as catalog from './catalog';

vi.mock('@/lib/supabase/server', () => ({ getServerSupabase: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

describe('mayServe', () => {
  it.each([
    ['anon', true, false, false],
    ['signed_in', true, true, false],
    ['admin', true, true, true],
  ] as const)('checks public, signed-in and admin audiences for %s', (viewer, publicAllowed, signedInAllowed, adminAllowed) => {
    const source = catalog.sourceByName('openfigi')!;
    vi.spyOn(catalog, 'sourceByName').withImplementation(
      () => ({ ...source, audience: 'signed_in' }),
      () => expect(mayServe('openfigi', undefined, viewer)).toBe(signedInAllowed),
    );
    expect(mayServe('openfigi', undefined, viewer)).toBe(publicAllowed);
    expect(mayServe('eastmoney', undefined, viewer)).toBe(adminAllowed);
  });

  it('uses a capability override only for its own domain', () => {
    const source = catalog.sourceByName('sec')!;
    vi.spyOn(catalog, 'sourceByName').mockReturnValue({
      ...source,
      capabilities: source.capabilities.map(cap => cap.domain === 'filings'
        ? { ...cap, audience: 'admin' }
        : cap),
    });
    expect(mayServe('sec', 'filings', 'signed_in')).toBe(false);
    expect(mayServe('sec', 'filings', 'admin')).toBe(true);
    expect(mayServe('sec', 'financial_facts', 'anon')).toBe(true);
    expect(mayServe('sec', 'quote', 'anon')).toBe(true);
    expect(mayServe('sec', undefined, 'anon')).toBe(true);
  });

  it('resolves catalog aliases and denies unknown sources even for admins', () => {
    expect(mayServe('edgar', 'filings', 'anon')).toBe(true);
    expect(mayServe('unknown', 'filings', 'admin')).toBe(false);
  });
});

describe('viewerLevel', () => {
  const getUser = vi.fn();
  const maybeSingle = vi.fn();
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const user = { id: 'viewer-id', factors: [{status:'verified',factor_type:'totp'}] };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getServerSupabase).mockResolvedValue(
      { auth: { getUser, getClaims: async () => ({data:{claims:{sub:user.id,aal:'aal2'}}}) }, from } as unknown as Awaited<ReturnType<typeof getServerSupabase>>,
    );
    getUser.mockResolvedValue({ data: { user }, error: null });
  });

  it('returns anon without reading profiles when there is no user', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await viewerLevel()).toBe('anon');
    expect(from).not.toHaveBeenCalled();
  });

  it('returns anon without reading profiles when auth returns an error', async () => {
    getUser.mockResolvedValue({ data: { user }, error: new Error('auth failed') });
    expect(await viewerLevel()).toBe('anon');
    expect(from).not.toHaveBeenCalled();
  });

  it('returns anon when the server client cannot be created', async () => {
    vi.mocked(getServerSupabase).mockRejectedValue(new Error('client unavailable'));
    expect(await viewerLevel()).toBe('anon');
    expect(from).not.toHaveBeenCalled();
  });

  it('returns anon when auth throws', async () => {
    getUser.mockRejectedValue(new Error('auth unavailable'));
    expect(await viewerLevel()).toBe('anon');
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    [{ role: 'admin' }, 'admin'],
    [{ role: 'user' }, 'signed_in'],
    [{ role: null }, 'signed_in'],
    [null, 'signed_in'],
  ] as const)('reads the current user’s role from profile %j', async (data, expected) => {
    maybeSingle.mockResolvedValue({ data, error: null });
    expect(await viewerLevel()).toBe(expected);
    expect(from).toHaveBeenCalledWith('profiles');
    expect(select).toHaveBeenCalledWith('role');
    expect(eq).toHaveBeenCalledWith('id', user.id);
  });

  it('returns signed_in when the profile lookup returns an error', async () => {
    maybeSingle.mockResolvedValue({ data: { role: 'admin' }, error: new Error('profile lookup failed') });
    expect(await viewerLevel()).toBe('signed_in');
  });

  it('returns signed_in when the profile lookup throws', async () => {
    maybeSingle.mockRejectedValue(new Error('profile unavailable'));
    expect(await viewerLevel()).toBe('signed_in');
  });
});

describe('route helpers', () => {
  it('returns null when the source is allowed', () => {
    expect(guardSource('sec', 'filings', 'anon')).toBeNull();
  });

  it.each(['anon', 'signed_in'] as const)('returns the same 403 JSON for %s', async (viewer) => {
    const response = guardSource('tushare', 'filings', viewer);
    expect(response?.status).toBe(403);
    expect(await response?.json()).toEqual({ error: 'source_restricted' });
  });

  it('filters sources while preserving cascade order', () => {
    expect(filterAllowedSources(['gleif', 'unknown', 'hkex', 'openfigi'], 'entity_identifiers', 'anon'))
      .toEqual(['gleif', 'openfigi']);
    expect(filterAllowedSources(['tushare', 'cninfo'], 'filings', 'signed_in')).toEqual([]);
  });
});
