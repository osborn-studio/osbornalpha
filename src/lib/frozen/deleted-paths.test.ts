import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const repoRoot = new URL('../../../', import.meta.url);

describe('deleted routes', () => {
  it.each([
    'src/app/(app)/briefs',
    'src/app/design',
    'src/app/api/stocks/[ticker]',
  ])('removes %s', (path) => {
    expect(existsSync(new URL(path, repoRoot))).toBe(false);
  });

  it('does not list the design showcase in middleware', () => {
    const middleware = readFileSync(new URL('src/middleware.ts', repoRoot), 'utf8');
    expect(middleware.includes("'/design'")).toBe(false);
  });
});
