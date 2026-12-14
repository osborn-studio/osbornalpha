import { quoteSourcesFor } from '@/lib/data/sources/registry';
import { isTushareConfigured } from '@/lib/data/sources/tushare-cached';
import { filterAllowedSources, type ViewerLevel } from '@/lib/sources/audience';
import { classifyMarket } from '@/lib/utils';

// Batch dispatches Wind and TWSE separately from the per-ticker fallback loop.
export function quoteProviders(ticker: string, viewer: ViewerLevel, batch?: { gateway: boolean }) {
  const market = classifyMarket(ticker);
  const registry = batch && market === 'TW' ? [] : quoteSourcesFor(market);
  const candidates = registry.map(s => s.name).filter(name => !batch || name !== 'datagateway-wind');
  if (batch?.gateway) candidates.unshift('datagateway-wind');
  if (batch && market === 'TW') candidates.push('twse');
  if (/\.(SH|SZ|BJ)$/i.test(ticker) && isTushareConfigured()) candidates.push('tushare');

  const allowed = filterAllowedSources(candidates, 'quote', viewer);
  return {
    // Unconfigured markets retain the existing pending response for admins.
    restricted: !allowed.length && (candidates.length > 0 || viewer !== 'admin'),
    allowed,
    sources: registry.filter(s => allowed.includes(s.name) && (!batch || s.name !== 'datagateway-wind')),
    tushare: allowed.includes('tushare'),
  };
}
