import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import enLanding from '../../../messages/en/landing.json';
import zhLanding from '../../../messages/zh/landing.json';
import enComponents from '../../../messages/en/components.json';
import zhComponents from '../../../messages/zh/components.json';
import AboutPage, { generateMetadata } from './page';

const { request } = vi.hoisted(() => ({
  request: { locale: 'zh' as 'zh' | 'en', coverageAvailable: true },
}));
const catalogs = {
  en: { landing: enLanding, components: enComponents },
  zh: { landing: zhLanding, components: zhComponents },
};

vi.mock('next-intl/server', () => ({
  getLocale: async () => request.locale,
  getTranslations: async (namespace: 'landing' | 'landing.about' | 'landing.about.meta') =>
    createTranslator({ locale: request.locale, messages: catalogs[request.locale], namespace }),
}));
vi.mock('@/lib/supabase/server', () => ({ serverIsSupabaseConfigured: () => false }));
vi.mock('@/lib/public-landing/read', () => ({
  landingDeps: {},
  readLanding: async () => ({
    coverage: {
      macroSeries: { status: 'ok', count: 111, asOf: '2026-12-01' },
      companies: request.coverageAvailable
        ? { status: 'ok', count: 222, asOf: '2026-12-02' }
        : { status: 'unavailable' },
      industries: { status: 'ok', count: 333, sic: 123, shenwan: 210, asOf: '2026-12-03' },
    },
  }),
}));

async function renderAbout(locale: 'zh' | 'en', coverageAvailable = true) {
  request.locale = locale;
  request.coverageAvailable = coverageAvailable;
  return renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: catalogs[locale], children: await AboutPage(),
  }));
}

it.each([
  { locale: 'zh', meta: '关于 · OsbornAlpha', headings: ['三条原则', '数据来源与覆盖', '是什么 / 不是什么'],
    principles: ['可回放', '事实与判断分开', '缺失就写缺失'],
    rows: ['不执行交易', '不预测价格，不荐股', '不是投资建议'] },
  { locale: 'en', meta: 'About · OsbornAlpha', headings: ['Three rules', 'Sources and coverage', 'What it is / What it is not'],
    principles: ['Replayable', 'Facts apart from judgments', 'Missing means missing'],
    rows: ['Does not execute trades', 'Does not forecast prices or recommend stocks', 'Not investment advice'] },
] as const)('renders the localized $locale principles, comparison and disclaimer', async ({ locale, meta, headings, principles, rows }) => {
  const markup = await renderAbout(locale);
  expect((await generateMetadata()).title).toEqual({ absolute: meta });
  expect(markup).toMatch(/<h1[^>]*>OsbornAlpha<\/h1>/);
  for (const heading of headings) expect(markup).toContain(heading);
  for (const principle of principles) expect(markup).toContain(principle);
  const table = markup.match(/<table[\s\S]*?<\/table>/)?.[0];
  expect(table?.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0].match(/<tr\b/g)).toHaveLength(3);
  for (const row of rows) expect(table).toContain(row);
  expect(markup).toContain(catalogs[locale].components.disclaimer.body);
  expect(markup).toContain(locale === 'en' ? 'Company — SEC EDGAR (US companies)' : '公司 — SEC EDGAR（美国公司）');
  expect(markup).toContain(`href="${locale === 'en' ? '/en/pricing' : '/pricing'}"`);
});

it('pairs each source with its own count and date, and shows when one is unavailable', async () => {
  const markup = await renderAbout('en');
  expect(markup).toMatch(/Macro — Federal Reserve[^<]*<\/[^>]+><p[^>]*>[^<]*111[^<]*2026-12-01/);
  expect(markup).toMatch(/Company — SEC EDGAR[^<]*<\/[^>]+><p[^>]*>[^<]*222[^<]*2026-12-02/);
  expect(markup).toMatch(/Industry — Aggregated[^<]*<\/[^>]+><p[^>]*>[^<]*123 US SIC industries · 210 China Shenwan industries[^<]*2026-12-03/);
  const partial = await renderAbout('en', false);
  expect(partial).toMatch(/Company — SEC EDGAR[^<]*<\/[^>]+><p[^>]*>Unavailable/);
  expect(partial).not.toContain('222');
});
