'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  WATCHLIST_STORAGE_KEY,
  parseWatchlistGroups,
  resolveInitialWatchlist,
  subscribeToWatchlist,
  writeLocalWatchlist,
  type WatchlistGroup,
} from '@/lib/watchlist/store';
import { createWatchlistSyncQueue, watchlistPendingStorageKey } from '@/lib/watchlist/client-sync';
import { useAccountOwner } from '@/components/AccountScope';
import { accountKey, accountStorage } from '@/lib/account-storage';
import { trackEvent } from '@/lib/analytics/client';

type WatchlistSyncQueue = ReturnType<typeof createWatchlistSyncQueue>;

const browserSyncQueues = new Map<string, WatchlistSyncQueue>();

function getBrowserSyncQueue(ownerId: string) {
  const existing = browserSyncQueues.get(ownerId);
  if (existing) return existing;

  const queue = createWatchlistSyncQueue({
    storage: accountStorage,
    storageKey: watchlistPendingStorageKey(ownerId),
    put: async (groups) => {
      const response = await fetch('/api/watchlist/sync', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ownerId, groups }),
      });
      if (!response.ok) return null;
      const body = await response.json();
      if (body?.ownerId !== ownerId || !Array.isArray(body?.groups)) return null;
      return parseWatchlistGroups(JSON.stringify(body.groups));
    },
    applyCanonical: groups => writeLocalWatchlist(groups, ownerId),
  });

  browserSyncQueues.set(ownerId, queue);
  return queue;
}

async function fetchServerWatchlist() {
  const response = await fetch('/api/watchlist/sync');
  if (!response.ok) return null;
  const body = await response.json();
  if (body?.mode !== 'server' || typeof body?.ownerId !== 'string' || !Array.isArray(body?.groups)) {
    return null;
  }
  const groups = parseWatchlistGroups(JSON.stringify(body.groups));
  return groups === null ? null : { ownerId: body.ownerId, groups };
}

export async function reconcileWatchlist(ownerId: string) {
  const queue = getBrowserSyncQueue(ownerId);
  const raw = accountStorage.getItem(watchlistPendingStorageKey(ownerId));
  if (raw !== null) {
    let pending: WatchlistGroup[] | null = null;
    try { pending = parseWatchlistGroups(raw); } catch { /* flush handles invalid records */ }
    if (pending) {
      writeLocalWatchlist(pending, ownerId);
      return queue.flush();
    }
    await queue.flush();
  }
  const key = accountKey(WATCHLIST_STORAGE_KEY, ownerId);
  const previous = accountStorage.getItem(key);
  try {
    const server = await fetchServerWatchlist();
    if (server?.ownerId !== ownerId) return false;
    if (!queue.hasPending() && accountStorage.getItem(key) === previous) {
      writeLocalWatchlist(server.groups, ownerId);
    }
    return true;
  } catch { return false; }
}

export function useWatchlist() {
  const ownerId = useAccountOwner();
  const [groups, setGroups] = useState<WatchlistGroup[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [syncIssue, setSyncIssue] = useState<'pending' | 'temporary' | null>(null);

  const updateStatus = useCallback(() => {
    const key = ownerId ? watchlistPendingStorageKey(ownerId) : accountKey(WATCHLIST_STORAGE_KEY, null);
    setSyncIssue(accountStorage.isVolatile(key) ? 'temporary'
      : ownerId && getBrowserSyncQueue(ownerId).hasPending() ? 'pending' : null);
  }, [ownerId]);

  useEffect(() => {
    let cancelled = false;
    setGroups(resolveInitialWatchlist(ownerId));
    const unsubscribe = subscribeToWatchlist(next => {
      setGroups(next);
      updateStatus();
    }, ownerId);
    const refresh = async () => {
      if (ownerId) await reconcileWatchlist(ownerId);
      if (!cancelled) {
        updateStatus();
        setHydrated(true);
      }
    };
    void refresh();
    window.addEventListener('online', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('online', refresh);
      unsubscribe();
    };
  }, [ownerId, updateStatus]);

  const persistGroups = useCallback((next: WatchlistGroup[]) => {
    if (!hydrated) return;
    trackEvent('watchlist_changed', {
      groups: next.length,
      tickers: next.reduce((sum, g) => sum + g.tickers.length, 0),
    });
    if (ownerId) void getBrowserSyncQueue(ownerId).enqueue(next);
    writeLocalWatchlist(next, ownerId);
  }, [hydrated, ownerId]);

  return { groups, hydrated, setGroups: persistGroups, syncIssue };
}
