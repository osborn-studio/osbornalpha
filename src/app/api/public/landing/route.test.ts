import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { LandingPayload } from '@/lib/public-landing/read';
import * as route from './route';

const payload = {
  figure: { status: 'unavailable' },
  coverage: {
    macroSeries: { status: 'ok', count: 24, asOf: '2026-11-13' },
    industries: { status: 'ok', count: 123, sic: 123, shenwan: null, asOf: '2026-11-13' },
    companies: { status: 'ok', count: 144, asOf: '2026-11-13' },
  },
} satisfies LandingPayload;

vi.mock('@/lib/public-landing/read', () => ({
  readLanding: async () => payload,
  landingDeps: {},
  LANDING_CACHE_SECONDS: 600,
}));

describe('/api/public/landing', () => {
  it('returns only the public payload with shared caching, including on partial failure', async () => {
    const response = await route.GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('s-maxage=600');
    expect(await response.json()).toEqual(payload);
  });

  it('ignores all query parameters', async () => {
    const get = route.GET as (request: Request) => Promise<Response>;
    const base = 'http://localhost/api/public/landing';
    const [plain, withQuery] = await Promise.all([
      get(new Request(base)),
      get(new Request(`${base}?seriesId=US_UNRATE&anything=else`)),
    ]);
    expect(await withQuery.json()).toEqual(await plain.json());
    expect(readFileSync('src/app/api/public/landing/route.ts', 'utf8')).not.toMatch(/searchParams/);
  });

  it.each(['HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'] as const)('returns 405 for %s', (method) => {
    const response = route[method]();
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('GET');
  });
});
