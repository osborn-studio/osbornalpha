import { accountKey, accountStorage } from '../account-storage';
import { MOCK_DATA } from '@/lib/data/mock';

export interface WatchlistGroup {
  id: string;
  name: string;
  tickers: string[];
}

export const WATCHLIST_STORAGE_KEY = 'stock-monitor:watchlist:v2';
export const WATCHLIST_CHANGED_EVENT = 'stock-monitor:watchlist-changed';

export function defaultWatchlistGroups(): WatchlistGroup[] {
  return MOCK_DATA.watchlist_groups.map((g) => ({
    id: g.id,
    name: g.name,
    tickers: [...g.tickers],
  }));
}

export function parseWatchlistGroups(raw: string | null): WatchlistGroup[] | null {
  if (!raw) return null;

  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return null;
  if (parsed.length === 0) return [];

  // Salvage parsing: skip malformed entries instead of discarding the whole
  // list — an all-or-nothing null here silently reset users to the mock
  // defaults (the amplifier behind the "my watchlist disappeared" bug).
  const groups: WatchlistGroup[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!id || !name) continue;
    const rawTickers: unknown[] = Array.isArray(item.tickers) ? item.tickers : [];
    const tickers = rawTickers
          .filter((ticker: unknown): ticker is string => typeof ticker === 'string')
          .map((ticker) => ticker.trim().toUpperCase())
          .filter(Boolean)

    groups.push({ id, name, tickers: Array.from(new Set(tickers)) });
  }

  // Everything malformed → treat as no local data (caller falls back).
  return groups.length ? groups : null;
}

export function readLocalWatchlist(ownerId: string | null): WatchlistGroup[] | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseWatchlistGroups(accountStorage.getItem(accountKey(WATCHLIST_STORAGE_KEY, ownerId)));
  } catch { return null; }
}

export function resolveInitialWatchlist(ownerId: string | null): WatchlistGroup[] {
  return readLocalWatchlist(ownerId) ?? (ownerId ? [] : defaultWatchlistGroups());
}

export function writeLocalWatchlist(groups: WatchlistGroup[], ownerId: string | null): void {
  if (typeof window === 'undefined') return;
  const key = accountKey(WATCHLIST_STORAGE_KEY, ownerId);
  accountStorage.setItem(key, JSON.stringify(groups));
  window.dispatchEvent(new CustomEvent(WATCHLIST_CHANGED_EVENT, { detail: key }));
}

export function subscribeToWatchlist(callback: (groups: WatchlistGroup[]) => void, ownerId: string | null): () => void {
  if (typeof window === 'undefined') return () => {};
  const key = accountKey(WATCHLIST_STORAGE_KEY, ownerId);
  const notify = () => callback(resolveInitialWatchlist(ownerId));
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) notify();
  };
  const onCustom = (event: Event) => {
    if ((event as CustomEvent<string>).detail === key) notify();
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener(WATCHLIST_CHANGED_EVENT, onCustom);

  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(WATCHLIST_CHANGED_EVENT, onCustom);
  };
}

export function uniqueWatchlistTickers(groups: WatchlistGroup[]): string[] {
  return Array.from(new Set(groups.flatMap((group) => group.tickers)));
}
