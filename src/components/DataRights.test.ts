import { createElement as h, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import zh from '../../messages/zh/common.json';
import en from '../../messages/en/common.json';
import industries from '../../messages/zh/industries.json';
import market from '../../messages/zh/market.json';
import { displayAccess, displayRights } from '@/lib/sources/display';
import { AudienceMarker, RightsProvider, Unavailable } from './DataRights';
import { RestrictedCards } from './macro/RestrictedCards';
import { SchemeSwitch } from './industries/SchemeLevelSwitch';
import { WatchlistTable } from './WatchlistTable';

function render(children: ReactNode, locale = 'zh') {
  return renderToStaticMarkup(h(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { common: locale === 'zh' ? zh : en, industries, market }, children,
  }));
}

it.each(['anon', 'signed_in'] as const)('keeps SIC and list navigation without restricted controls for %s', viewer => {
  const value = displayRights(viewer);
  const html = render(h(RightsProvider, { value },
    h(SchemeSwitch, { path: '/intel/industries', search: {}, scheme: 'sic', access: value.scheme }),
    h(Unavailable, { kind: 'market', access: value.cnFacts }),
    h(WatchlistTable, { groups: [{ id: 'a', name: 'A', tickers: ['FIXT'] }], quotes: {}, identities: {}, loadedAt: null })));
  expect(html).toContain('SIC');
  expect(html).not.toMatch(/sw2021|href="\/login"|<nav/);
  expect(html).toContain('该市场数据暂不提供');
  expect(html).toContain('/stock/FIXT');
  expect(html).toContain('行情暂不提供');
  expect(html).not.toMatch(/<table|data-prov-scope="live"/);
});

it('shows a sign-in link only when signing in unlocks the source', () => {
  const access = displayAccess('anon', level => level !== 'anon');
  expect(render(h(Unavailable, { access, kind: 'quotes' }), 'en')).toContain('Sign in to view');
  expect(render(h(Unavailable, { access: displayRights('anon').quotes }))).not.toContain('/login');
  expect(render(h(AudienceMarker, { access: displayAccess('admin', level => level !== 'anon') }))).toContain('来源受众：signed_in');
  expect(render(h(AudienceMarker, { access: displayRights('admin').quotes }))).toContain('来源受众：admin');
  expect(render(h(AudienceMarker, { access: displayAccess('admin', () => true) }))).toBe('');
});

it('retains the order and publisher of unavailable macro cards without interactions', () => {
  const html = render(h(RestrictedCards, { region: 'US', ids: ['US_DGS10', 'US_DFF'], access: {} }), 'en');
  expect(html.match(/Not available/g)).toHaveLength(2);
  expect(html).toContain('Monthly');
  expect(html).toContain('Federal Reserve');
  expect(html).not.toMatch(/<button|<a |<svg|FRED/);
});

it('shows a live notice for a permitted quote batch with the actual read time',()=>{
 const value=displayRights('admin');
 const html=render(h(RightsProvider,{value},h(WatchlistTable,{groups:[{id:'g',name:'G',tickers:['FIXT']}],
  quotes:{FIXT:{source:'Fixture',ticker:'FIXT',price:5,updated_at:'2026-01-01T00:00:00Z',change_pct:1,change:0,open:4,high:6,low:4} as never},
  identities:{},loadedAt:Date.parse('2026-01-01T01:00:00Z')})));
 expect(html).toContain('data-prov-scope="live"');
 expect(html).toContain('data-prov-source="Fixture"');
 expect(html).toContain('data-prov-fetched-at="2026-01-01T01:00:00.000Z"');
});
