import { reconcileWatchlist } from '../hooks/useWatchlist';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readLocalWatchlist, subscribeToWatchlist, WATCHLIST_STORAGE_KEY, writeLocalWatchlist } from './store';
import { addCustomStock, getCustomStock } from '../data/custom-stocks';
import { watchlistPendingStorageKey } from './client-sync';

const groups = [{ id: 'one', name: 'One', tickers: ['TEST'] }];
const values = new Map<string, string>();
beforeEach(() => {
  values.clear();
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  } }));
});
afterEach(() => vi.unstubAllGlobals());

it('uses separate account and guest snapshots and leaves legacy entries untouched', () => {
  values.set(WATCHLIST_STORAGE_KEY, JSON.stringify(groups));
  expect(readLocalWatchlist(null)).toBeNull();
  writeLocalWatchlist(groups, null);
  expect(readLocalWatchlist('a')).toBeNull();
  writeLocalWatchlist(groups, 'a');
  expect(readLocalWatchlist('b')).toBeNull();
  expect(readLocalWatchlist(null)).toEqual(groups);
  expect(readLocalWatchlist('a')).toEqual(groups);
  expect(values.get(WATCHLIST_STORAGE_KEY)).toBe(JSON.stringify(groups));
});
it('filters tab and document notifications by owner', () => {
  const update = vi.fn();
  const off = subscribeToWatchlist(update, 'b');
  writeLocalWatchlist(groups, 'a');
  const notify = (key: string) => window.dispatchEvent(Object.assign(new Event('storage'), { key }));
  notify(WATCHLIST_STORAGE_KEY + ':a');
  expect(update).not.toHaveBeenCalled();
  values.set(WATCHLIST_STORAGE_KEY + ':b', '[]');
  notify(WATCHLIST_STORAGE_KEY + ':b');
  expect(update).toHaveBeenCalledWith([]);
  off();
});
it('scopes custom securities in memory and storage', () => {
  const stock = { t: 'TEST', n: 'Test', m: 'US' } as const;
  addCustomStock(stock, 'a');
  expect(getCustomStock('TEST', 'b')).toBeUndefined();
  expect(getCustomStock('TEST', 'a')).toEqual(stock);
});
it('keeps an in-memory snapshot when browser storage is unavailable', () => {
  Object.defineProperty(window, 'localStorage', { get() { throw Error('disabled'); } });
  writeLocalWatchlist(groups, 'memory');
  expect(readLocalWatchlist('memory')).toEqual(groups);
  expect(readLocalWatchlist('other')).toBeNull();
});
it('restores pending edits before refreshing and retries on reconnect', async () => {
  values.set(watchlistPendingStorageKey('a'), JSON.stringify(groups));
  const request = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(Response.json({ ownerId: 'a', groups }));
  vi.stubGlobal('fetch', request);
  await reconcileWatchlist('a');
  expect(readLocalWatchlist('a')).toEqual(groups);
  expect(values.has(watchlistPendingStorageKey('a'))).toBe(true);
  await reconcileWatchlist('a');
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ ownerId: 'a', groups });
  expect(values.has(watchlistPendingStorageKey('a'))).toBe(false);
});
it('applies delayed results to the requested account and accepts an empty server list', async () => {
  let finish!: (r: Response) => void;
  const request = vi.fn().mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(Response.json({ mode: 'server', ownerId: 'b', groups: [] }));
  vi.stubGlobal('fetch', request);
  writeLocalWatchlist(groups, null);
  const first = reconcileWatchlist('a');
  await reconcileWatchlist('b');
  finish(Response.json({ mode: 'server', ownerId: 'a', groups }));
  await first;
  expect(readLocalWatchlist('b')).toEqual([]);
  expect(readLocalWatchlist('a')).toEqual(groups);
  expect(request).toHaveBeenCalledTimes(2);
});

it('keeps a pending snapshot until its owner receives a matching acknowledgement', async () => {
  const pending = watchlistPendingStorageKey('a');
  values.set(pending, JSON.stringify(groups));
  let finish!: (r: Response) => void;
  const request = vi.fn().mockReturnValueOnce(new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal('fetch', request);
  const first = reconcileWatchlist('a');
  const resumed = reconcileWatchlist('a');
  const update = vi.fn();
  const off = subscribeToWatchlist(update, 'b');
  finish(Response.json({ ownerId: 'b', groups: [] }));
  await expect(Promise.all([first, resumed])).resolves.toEqual([false, false]);
  expect(request).toHaveBeenCalledOnce();
  expect(update).not.toHaveBeenCalled();
  expect(values.get(pending)).toBe(JSON.stringify(groups));
  expect(readLocalWatchlist('a')).toEqual(groups);
  off();
});

it('refreshes from the server after an invalid pending record', async () => {
  values.set(watchlistPendingStorageKey('a'), '{');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ mode: 'server', ownerId: 'a', groups })));
  await reconcileWatchlist('a');
  expect(readLocalWatchlist('a')).toEqual(groups);
});
