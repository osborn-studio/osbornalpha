import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import en from '../../../messages/en/company.json';
import zh from '../../../messages/zh/company.json';
import { FilingsView } from './FilingsView';

const { parse } = createRequire(import.meta.url)('next/dist/compiled/node-html-parser');

vi.mock('./useCompanyFetch', () => ({
  useCompanyFetch: () => {
    const filing = { formType: '10-K', source: 'edgar', citation: 'edgar', factCount: 42 };
    const nonstandard = [{
      concept: 'Revenue', duration: 'NONSTANDARD', start: '2025-01-01', end: '2025-01-31', value: '123', unit: 'USD',
    }];
    const filings = [{ ...filing, filingId: 'a', nonstandard }, { ...filing, filingId: 'b' }];
    return { state: { status: 'ok', data: { filings } } };
  },
}));

for (const [locale, company, label] of [['en', en, 'Non-standard periods (1)'], ['zh', zh, '非标准期间（1）']] as const) {
  it(`shows localized non-standard periods only for filings that have them (${locale})`, () => {
    const root = parse(renderToStaticMarkup(createElement(NextIntlClientProvider, {
      locale, timeZone: 'UTC', messages: { company },
      children: createElement(FilingsView, { ticker: 'TEST', market: 'US', asOf: null }),
    })));
    expect(root.querySelectorAll('details')).toHaveLength(1);
    const details = root.querySelector('td.num > details');
    expect(details.parentNode.textContent).toMatch(/^42/);
    const summary = details.querySelector('summary');
    expect(summary.textContent).toBe(label);
    expect(summary.classList.contains('min-h-[44px]')).toBe(true);
    expect(details.querySelector('p').textContent).toBe(company.filings.nonstandardNote);
    expect(details.querySelector('div').textContent).toBe('Revenue · 2025-01-01 – 2025-01-31 · 123 USD');
  });
}
