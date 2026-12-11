import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import en from '../../../messages/en/landing.json';
import zh from '../../../messages/zh/landing.json';
import type { LandingPayload } from '@/lib/public-landing/read';
import { CoverageLine } from './CoverageLine';

function render(locale: 'zh' | 'en', coverage: LandingPayload['coverage'][keyof LandingPayload['coverage']], kind: keyof LandingPayload['coverage'] = 'macroSeries') {
  const markup = renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { landing: locale === 'en' ? en : zh },
    children: createElement(CoverageLine, { kind, coverage }),
  }));
  return markup.replace(/<[^>]*>/g, '');
}

it.each([
  ['zh', '35 个序列 · 截至 2026-11-13', '暂不可用'],
  ['en', '35 series · as of 2026-11-13', 'Unavailable'],
] as const)('renders the count and date only when available in %s', (locale, available, unavailable) => {
  expect(render(locale, { status: 'ok', count: 35, asOf: '2026-11-13T12:10:00Z' })).toBe(available);
  expect(render(locale, { status: 'unavailable' })).toBe(unavailable);
});

it.each([
  ['zh', '120 个美国 SIC 行业', '270 个中国申万行业'],
  ['en', '120 US SIC industries', '270 China Shenwan industries'],
] as const)('separates SIC and Shenwan coverage in %s, omitting an unreadable Shenwan count', (locale, sic, shenwan) => {
  const asOf = '2026-11-13T12:10:00Z';
  const complete = render(locale, { status: 'ok', count: 390, sic: 120, shenwan: 270, asOf }, 'industries');
  expect(complete).toContain(`${sic} · ${shenwan}`);
  expect(complete).toContain('2026-11-13');
  expect(complete).not.toMatch(/T\d{2}:.*Z/);
  const partial = render(locale, { status: 'ok', count: 120, sic: 120, shenwan: null, asOf }, 'industries');
  expect(partial).toContain(sic);
  expect(partial).not.toContain(shenwan);
});
