import { describe, expect, it } from 'vitest';
import { FROZEN_API_PREFIXES, FROZEN_PAGE_EXACT, FROZEN_PAGE_PREFIXES, isFrozenPath } from './routes';

describe('isFrozenPath', () => {
  it('lists the frozen routes', () => {
    expect(FROZEN_PAGE_PREFIXES).toEqual(['/radar', '/backtest', '/research', '/tools/primary']);
    expect(FROZEN_PAGE_EXACT).toEqual(['/tools']);
    expect(FROZEN_API_PREFIXES).toEqual([
      '/api/radar', '/api/backtest', '/api/signals', '/api/perspectives', '/api/brief',
      '/api/research', '/api/cron/daily-brief', '/api/cron/daily-radar', '/api/cron/research-daily',
    ]);
  });

  it.each(FROZEN_PAGE_PREFIXES)('freezes the page prefix %s and its descendants', (prefix) => {
    expect(isFrozenPath(prefix)).toBe('page');
    expect(isFrozenPath(prefix + '/x')).toBe('page');
  });

  it('freezes /tools exactly', () => {
    expect(isFrozenPath('/tools')).toBe('page');
    expect(isFrozenPath('/tools/dcf')).toBeNull();
  });

  it.each(FROZEN_API_PREFIXES)('freezes the API prefix %s and its descendants', (prefix) => {
    expect(isFrozenPath(prefix)).toBe('api');
    expect(isFrozenPath(prefix + '/x')).toBe('api');
  });

  it.each([
    '/macro', '/intel/industries', '/stock/AAPL', '/copilot', '/watchlist',
    '/portfolio/review', '/analyst', '/researcher', '/radars',
    '/api/evaluator/v1/observations/1', '/api/dcf/AAPL', '/api/briefing',
    '/api/cron/facts-sync',
  ])('does not freeze %s', (pathname) => {
    expect(isFrozenPath(pathname)).toBeNull();
  });
});
