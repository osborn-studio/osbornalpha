export const NAV_ITEMS = [
  { id: 'research', navKey: 'research', href: '/macro', match: ['/macro', '/intel', '/stock'] },
  { id: 'assistant', navKey: 'assistant', href: '/copilot', match: ['/copilot'] },
  { id: 'watchlist', navKey: 'watchlist', href: '/watchlist', match: ['/watchlist'] },
  { id: 'portfolio', navKey: 'portfolio', href: '/portfolio', match: ['/portfolio', '/analyst'] },
  { id: 'settings', navKey: 'settings', href: '/settings', match: ['/settings'] },
] as const;
export type NavId = typeof NAV_ITEMS[number]['id'];
export const PHONE_TAB_IDS = ['research', 'assistant', 'watchlist', 'portfolio'] as const;
export const MORE_IDS = ['settings'] as const satisfies readonly NavId[];
export function activeNavId(pathname: string): NavId | null {
  return NAV_ITEMS.find(item => item.match.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)))?.id ?? null;
}
export function isMoreActive(pathname: string): boolean {
  const id = activeNavId(pathname);
  return MORE_IDS.some(moreId => id === moreId);
}
