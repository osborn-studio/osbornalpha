import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import en from '../../../messages/en/landing.json';
import zh from '../../../messages/zh/landing.json';
import type { LandingPayload } from '@/lib/public-landing/read';
import { CoverageLine } from './CoverageLine';

function render(locale: 'zh' | 'en', coverage: LandingPayload['coverage']['macroSeries']) {
  const markup = renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { landing: locale === 'en' ? en : zh },
    children: createElement(CoverageLine, { kind: 'macroSeries', coverage }),
  }));
  return markup.replace(/<[^>]*>/g, '');
}

it.each([
  ['zh', '35 个序列 · 截至 2026-11-13', '暂不可用'],
  ['en', '35 series · as of 2026-11-13', 'Unavailable'],
] as const)('renders the count and date only when available in %s', (locale, available, unavailable) => {
  expect(render(locale, { status: 'ok', count: 35, asOf: '2026-11-13' })).toBe(available);
  expect(render(locale, { status: 'unavailable' })).toBe(unavailable);
});
