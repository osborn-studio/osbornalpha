import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import en from '../../messages/en/market.json';
import zh from '../../messages/zh/market.json';
import { CopilotFab } from './CopilotFab';

vi.mock('next/navigation', () => ({ usePathname: () => '/macro' }));

it.each([['en', en], ['zh', zh]] as const)('uses an accessible stroke icon with emoji-free copy in %s', (locale, market) => {
  const markup = renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { market }, children: createElement(CopilotFab),
  }));
  expect(markup).toContain(`aria-label="${market.fab.openAria}"`);
  expect(markup).toMatch(/<svg\b[^>]*stroke="currentColor"/);
  expect(markup).not.toMatch(/\p{Extended_Pictographic}/u);
  expect(market.fab.title).not.toMatch(/\p{Extended_Pictographic}/u);
});
