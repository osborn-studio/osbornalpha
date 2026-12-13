import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FROZEN_API_PREFIXES } from './routes';

describe('Vercel cron configuration', () => {
  const { crons } = JSON.parse(
    readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8'),
  ) as { crons: { path: string }[] };
  const paths = crons.map(({ path }) => path);

  it('does not schedule frozen APIs', () => {
    expect(paths.filter((path) => FROZEN_API_PREFIXES.some((prefix) => path.startsWith(prefix)))).toEqual([]);
  });

  it('keeps US facts and macro sync scheduled', () => {
    expect(paths).toContain('/api/cron/facts-sync?market=US');
    expect(paths).toContain('/api/cron/macro-sync');
  });
});
