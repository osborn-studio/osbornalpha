import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  anon: { role: 'anon' },
  classificationTree: vi.fn().mockResolvedValue([{ code: '1000' }, { code: '2000' }]),
  activeRun: vi.fn(),
  vendorDb: vi.fn(),
  universe: vi.fn(),
}));

vi.mock('@/lib/supabase/anon', () => ({ getAnonSupabase: () => mocks.anon }));
vi.mock('@/lib/industry/db', () => ({
  supabaseIndustryDb: () => ({ classificationTree: mocks.classificationTree }),
}));
vi.mock('@/lib/industry/vendor/db', () => ({
  supabaseVendorIndustryDb: mocks.vendorDb,
}));
vi.mock('@/lib/industry/vendor/sw2021-tree', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/industry/vendor/sw2021-tree')>(),
  swUniverse: mocks.universe,
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.vendorDb.mockReturnValue({ activeRun: mocks.activeRun });
  mocks.activeRun.mockReset().mockImplementation(async (_kind: string, level: number) => ({ level }));
  mocks.universe.mockReset().mockImplementation((level: number) => Array.from({ length: level }, () => ({})));
});

it('skips the restricted Shenwan store', async () => {
  const { landingDeps } = await import('./read');
  expect(await landingDeps.industries()).toMatchObject({ sic: 2, shenwan: null });
  expect(mocks.vendorDb).not.toHaveBeenCalled();
  expect(mocks.classificationTree.mock.calls).toEqual([['sic', 'sec-current']]);
});

async function allowShenwan() {
  const audience = await import('@/lib/sources/audience');
  vi.spyOn(audience, 'mayServe').mockImplementation((source, domain, viewer) =>
    source === 'gildata' && domain === 'industry_classification' && viewer === 'anon');
}

it('counts public Shenwan levels through the anonymous client', async () => {
  await allowShenwan();
  const { landingDeps } = await import('./read');
  expect(await landingDeps.industries()).toMatchObject({ sic: 2, shenwan: 6 });
  expect(mocks.vendorDb).toHaveBeenCalledWith(mocks.anon);
});

it.each(['unreadable', 'empty'])('still returns SIC when vendor coverage is %s', async state => {
  await allowShenwan();
  if (state === 'unreadable') mocks.activeRun.mockRejectedValue(new Error('permission denied'));
  else mocks.activeRun.mockResolvedValue(null);
  const { landingDeps } = await import('./read');
  expect(await landingDeps.industries()).toMatchObject({ sic: 2, shenwan: null });
});
