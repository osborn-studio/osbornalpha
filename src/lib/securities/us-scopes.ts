export const secEnabled = () => process.env.SEC_US_UNIVERSE_ENABLED === '1';

export const usUniverses = () => secEnabled()
  ? ['us_sec_revenue_top500', 'us_china'] as const
  : ['sp500', 'nasdaq_top500', 'us_china'] as const;

export function quarterStart(date: string) {
  const month = Math.floor((Number(date.slice(5, 7)) - 1) / 3) * 3 + 1;
  return date.slice(0, 5) + String(month).padStart(2, '0') + '-01';
}

export function usMembershipFilter(universe: string) {
  return {
    universe, is_active: true,
    ...(secEnabled() ? { source: universe === 'us_china' ? 'sec_submissions' : 'edgar' } : {}),
  };
}
