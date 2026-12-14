import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const dir = 'src/components/track-record/';
const source = (name: string) => readFileSync(name, 'utf8');

it('uses neutral status marks', () => {
  expect(source(dir + 'StatusMark.tsx')).not.toMatch(/(?:--|text-|bg-|border-)(?:up|down|bullish|bearish|red|green)|#[a-f0-9]{3}/i);
});

it('reads evidence through the existing drawer and keeps snapshots off the page', () => {
  const files = readdirSync(dir).filter(f => f.endsWith('.tsx')).map(f => dir + f);
  for (const file of [...files, 'src/app/track-record/page.tsx']) {
    expect(source(file)).not.toMatch(/\.inputs\b|\[['"]inputs['"]\]|\{\s*inputs\b/);
  }
  expect(source(dir + 'UnitDetail.tsx')).toContain('<InputsDrawer');
  expect(source(dir + 'UnitTable.tsx')).toContain('aria-expanded=');
});

it('keeps the four notices permanently visible and both locale paths public', () => {
  const page = source('src/app/track-record/page.tsx');
  for (const key of ['scope', 'coverage', 'sample', 'advice']) expect(page).toContain('disc.' + key);
  expect(page).not.toMatch(/<details|<summary|aria-expanded|<button/);
  expect(page).toContain('notFound()');
  expect(source('src/middleware.ts')).toMatch(/PUBLIC_PATHS = new Set\(\[[^\]]*'\/track-record'/);
  expect(source('src/components/landing/PublicShell.tsx')).toContain("'/track-record'");
});
