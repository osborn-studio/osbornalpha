export const FROZEN_PAGE_PREFIXES: readonly string[] = [
  '/radar',
  '/backtest',
  '/research',
  '/tools/primary',
];

export const FROZEN_PAGE_EXACT: readonly string[] = ['/tools'];

export const FROZEN_API_PREFIXES: readonly string[] = [
  '/api/radar',
  '/api/backtest',
  '/api/signals',
  '/api/perspectives',
  '/api/brief',
  '/api/research',
  '/api/cron/daily-brief',
  '/api/cron/daily-radar',
  '/api/cron/research-daily',
];

export function isFrozenPath(pathname: string): 'page' | 'api' | null {
  const matchesPrefix = (prefix: string) => pathname === prefix || pathname.startsWith(prefix + '/');
  if (FROZEN_API_PREFIXES.some(matchesPrefix)) return 'api';
  if (FROZEN_PAGE_EXACT.includes(pathname) || FROZEN_PAGE_PREFIXES.some(matchesPrefix)) return 'page';
  return null;
}
