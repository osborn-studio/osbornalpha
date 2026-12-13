import { activeNavId, NAV_ITEMS } from './nav/nav-items';

export function isTabActive(pathname: string, href: string): boolean {
  const item = NAV_ITEMS.find(item => item.href === href.split('?')[0]);
  return item !== undefined && item.id === activeNavId(pathname);
}
