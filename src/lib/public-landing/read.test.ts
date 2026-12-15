import * as audience from '@/lib/sources/audience';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readLanding, type LandingDeps } from './read';

const figure = {
  seriesId: 'US_CPI_YOY', value: 2.9, unit: 'percent' as const,
  observationPeriod: '2026-10', publisher: 'U.S. Bureau of Labor Statistics',
  fetchedAt: '2026-11-13T12:00:00Z', contentHash: 'a'.repeat(64),
  sourceUrl: 'https://api.bls.gov/publicAPI/v1/timeseries/data/CUSR0000SA0',
};
const counts = {
  macroSeries: { count: 35, asOf: '2026-11-13' },
  industries: { count: 137, sic: 120, shenwan: 17, asOf: '2026-11-12' },
  companies: { count: 462, asOf: '2026-11-11' },
};
const unavailable = { status: 'unavailable' };
const deps = () => ({
  figure: vi.fn(async (_seriesId: string) => ({ ...figure, privateField: 'omitted' })),
  macroSeries: vi.fn(async () => ({ ...counts.macroSeries, privateField: 'omitted' })),
  industries: vi.fn(async () => ({ ...counts.industries, privateField: 'omitted' })),
  companies: vi.fn(async () => counts.companies),
}) satisfies LandingDeps;

const complete = {
  figure: { ...figure, status: 'ok' },
  coverage: {
    macroSeries: { ...counts.macroSeries, status: 'ok' },
    industries: { ...counts.industries, status: 'ok' },
    companies: { ...counts.companies, status: 'ok' },
  },
};

it('includes public CPI and excludes Shenwan from the count', async () => {
  const readers = deps();
  expect(await readLanding(readers)).toEqual({
    figure: complete.figure,
    coverage: { ...complete.coverage, industries: { ...complete.coverage.industries, count: 120, shenwan: null } },
  });
  expect(readers.figure).toHaveBeenCalledOnce();
});

describe('readLanding with public inputs', () => {
  beforeEach(() => { vi.spyOn(audience, 'mayServe').mockReturnValue(true); });
  afterEach(() => vi.restoreAllMocks());

  it('reads only the selected series and projects public fields', async () => {
    const readers = deps();
    expect(await readLanding(readers)).toEqual(complete);
    expect(readers.figure).toHaveBeenCalledExactlyOnceWith('US_CPI_YOY');
  });

  it.each(['figure', 'macroSeries', 'industries', 'companies'] as const)(
    'isolates a %s failure', async (part) => {
      const readers = deps();
      readers[part].mockRejectedValue(new Error('read failed'));
      expect(await readLanding(readers)).toEqual(part === 'figure'
        ? { ...complete, figure: unavailable }
        : { ...complete, coverage: { ...complete.coverage, [part]: unavailable } });
    },
  );

  it('rejects a different series even if the reader returns it', async () => {
    const readers = deps();
    readers.figure.mockResolvedValue({ ...figure, seriesId: 'US_UNRATE', privateField: 'omitted' });
    expect(await readLanding(readers)).toEqual({ ...complete, figure: unavailable });
  });
});
