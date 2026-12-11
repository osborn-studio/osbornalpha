import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import en from '../../../messages/en/landing.json';
import zh from '../../../messages/zh/landing.json';
import type { LandingPayload } from '@/lib/public-landing/read';
import { FigureWithSource } from './FigureWithSource';

const figure = {
  status: 'ok', seriesId: 'US_CPI_YOY', value: 2.9, unit: 'percent',
  observationPeriod: '2026-10', publisher: 'BLS via FRED',
  fetchedAt: '2026-11-13T12:00:00Z', contentHash: 'a1b2c3d4e5f6' + '0'.repeat(52),
  sourceUrl: 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL',
} as const;

function render(locale: 'zh' | 'en', data: LandingPayload['figure']) {
  return renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { landing: locale === 'en' ? en : zh },
    children: createElement(FigureWithSource, { figure: data }),
  }));
}

it.each([
  ['zh', '真实数据 · 2026-10 读数', '存档时间'],
  ['en', 'Live data · reading for 2026-10', 'Archived at'],
] as const)('renders the period and formatted archive time in %s', (locale, caption, archiveLabel) => {
  const markup = render(locale, figure);
  for (const text of ['2.9%', figure.observationPeriod, figure.publisher, figure.seriesId, caption, archiveLabel, '2026-11-13 12:00 UTC', 'a1b2c3d4e5f6']) {
    expect(markup).toContain(text);
  }
  expect(markup).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[^<]*Z/);
  expect(markup).not.toContain(figure.contentHash);
  expect(markup).toContain(`href="${figure.sourceUrl}"`);
  expect(markup).toMatch(/href="#([^"]+)"/);
  const anchor = /href="#([^"]+)"/.exec(markup)?.[1];
  expect(markup).toContain(`id="${anchor}"`);
});

it.each([
  ['zh', '暂不可用 — 现在读不到这个数字。登录后可在宏观页查看。'],
  ['en', 'Unavailable — this number cannot be read right now. Log in to see it on the macro page.'],
] as const)('renders only the unavailable state in %s', (locale, message) => {
  const text = render(locale, { status: 'unavailable' }).replace(/<[^>]*>/g, '');
  expect(text).toContain(message);
  expect(text).not.toMatch(/\p{Nd}/u);
});
