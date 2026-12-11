import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { isFrozenPath } from './routes';

const frozenDirectories = [
  'src/lib/frozen',
  'src/app/(app)/radar',
  'src/app/(app)/backtest',
  'src/app/(app)/research',
  'src/app/(app)/tools/primary',
  'src/app/(app)/stock/[ticker]/legacy',
  ...['radar', 'backtest', 'signals', 'perspectives', 'brief', 'research'].map(route => `src/app/api/${route}`),
  ...['daily-brief', 'daily-radar', 'research-daily'].map(route => `src/app/api/cron/${route}`),
  'src/lib/research',
  'src/lib/brief',
  'src/components/research',
];
const frozenFiles = new Set([
  'src/app/(app)/tools/page.tsx',
  'src/components/ManualDeliveryControls.tsx',
]);

function* sourceFiles(dir: string): Generator<string> {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory() && !frozenDirectories.includes(path)) yield* sourceFiles(path);
    if (item.isFile() && /\.tsx?$/.test(path) && !/\.test\./.test(path) && !frozenFiles.has(path)) yield path;
  }
}

it('has no references to frozen or deleted paths outside frozen code', () => {
  const hits: string[] = [];
  for (const file of sourceFiles('src')) {
    const lines = readFileSync(file, 'utf8').split('\n');
    for (const [index, line] of lines.entries()) {
      for (const [, , literal] of line.matchAll(/(['"`])(\/(?!\/)[^'"`\r\n]*)\1/g)) {
        const pathname = literal.split(/[?#]|\$\{/)[0];
        if (isFrozenPath(pathname) || /^\/(?:briefs|design|legacy-demo)(?:\/|$)|^\/api\/stocks\//.test(pathname)) {
          hits.push(`${file}:${index + 1} ${literal}`);
        }
      }
    }
  }
  expect(hits, hits.join('\n')).toEqual([]);
});

it('does not mock the frozen signals endpoint in grouped holdings e2e', () => {
  expect(readFileSync('e2e/portfolio-grouped-holdings.spec.ts', 'utf8')).not.toContain('/api/signals');
});
