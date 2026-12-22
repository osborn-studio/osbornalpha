/**
 * Client-side registry of stocks added via search (Eastmoney API).
 * Persists to localStorage so subsequent renders see correct name / market.
 *
 * Browser-only: all functions are no-ops on the server.
 */

import { accountKey, accountStorage } from '../account-storage';
import type { Market } from '../supabase/database.types';

const KEY = 'stock-monitor:custom-stocks:v1';

export interface CustomStock {
  t: string;       // canonical ticker
  n: string;       // name
  py?: string;     // pinyin
  m: Market;
}

export function getCustomStock(ticker: string, ownerId: string | null): CustomStock | undefined {
  return getAllCustomStocks(ownerId)[ticker];
}

export function getAllCustomStocks(ownerId: string | null): Record<string, CustomStock> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(accountStorage.getItem(accountKey(KEY, ownerId)) ?? '{}') ?? {};
  } catch { return {}; }
}

export function addCustomStock(stock: CustomStock, ownerId: string | null): void {
  if (typeof window === 'undefined') return;
  const all = getAllCustomStocks(ownerId);
  all[stock.t] = stock;
  accountStorage.setItem(accountKey(KEY, ownerId), JSON.stringify(all));
}

export function removeCustomStock(ticker: string, ownerId: string | null): void {
  if (typeof window === 'undefined') return;
  const all = getAllCustomStocks(ownerId);
  delete all[ticker];
  accountStorage.setItem(accountKey(KEY, ownerId), JSON.stringify(all));
}
