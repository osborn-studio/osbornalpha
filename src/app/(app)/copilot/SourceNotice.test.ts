import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it } from 'vitest';
import en from '../../../../messages/en/market.json';
import zh from '../../../../messages/zh/market.json';
import { SourceNotice } from './SourceNotice';

it.each([
  ['zh', zh, '回答中的数字暂不带出处'],
  ['en', en, 'do not carry sources yet'],
] as const)('shows a permanent source notice in %s', (locale, market, text) => {
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { market }, children: createElement(SourceNotice),
  }));
  expect(html).toContain('role="note"');
  expect(html).toContain(text);
  expect(html).not.toMatch(/<button\b|role="button"/);
});
