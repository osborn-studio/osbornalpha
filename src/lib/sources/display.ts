import { mayServe, type ViewerLevel } from './audience';
import { SOURCE_CATALOG, type Audience } from './catalog';

export type DisplayAccess = { allowed: boolean; login: boolean; marker?: Exclude<Audience, 'public'> };

// Project the same gate at each viewer level. No catalog or viewer identity is sent to clients.
export function displayAccess(viewer: ViewerLevel, allows: (level: ViewerLevel) => boolean): DisplayAccess {
  const allowed = allows(viewer);
  const audience = allows('anon') ? 'public' : allows('signed_in') ? 'signed_in' : 'admin';
  return {
    allowed, login: !allowed && viewer === 'anon' && audience === 'signed_in',
    marker: allowed && viewer === 'admin' && audience !== 'public' ? audience : undefined,
  };
}

export function displayRights(viewer: ViewerLevel) {
  const quotes = SOURCE_CATALOG.filter(s => s.capabilities.some(c => c.domain === 'quote'));
  return {
    quotes: displayAccess(viewer, level => quotes.some(s => mayServe(s.id, 'quote', level))),
    scheme: displayAccess(viewer, level => mayServe('gildata', 'industry_classification', level)),
    cnFacts: displayAccess(viewer, level => mayServe('tushare', 'financial_facts', level)),
  };
}
