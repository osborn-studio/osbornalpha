import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { expect, it, vi } from 'vitest';
import en from '../../messages/en/landing.json';
import zh from '../../messages/zh/landing.json';
import LandingPage, { generateMetadata } from './page';

const fixtures = vi.hoisted(() => ({ locale: 'zh' as 'zh' | 'en', authed: false }));
const dictionaries = { en, zh };
vi.mock('next-intl/server', () => ({
  getLocale: async () => fixtures.locale,
  getTranslations: async (namespace: 'landing' | 'landing.meta') =>
    createTranslator({ locale: fixtures.locale, messages: { landing: dictionaries[fixtures.locale] }, namespace }),
}));
vi.mock('@/lib/supabase/server', () => ({
  serverIsSupabaseConfigured: () => true,
  getServerSupabase: async () => ({
    auth: { getUser: async () => ({ data: { user: fixtures.authed ? { id: 'signed-in' } : null } }) },
  }),
}));
vi.mock('@/lib/public-landing/read', () => ({
  landingDeps: {},
  readLanding: async () => {
    const unavailable = { status: 'unavailable' };
    return { figure: unavailable, coverage: { macroSeries: unavailable, industries: unavailable, companies: unavailable } };
  },
}));

async function render(locale: typeof fixtures.locale, authed: boolean) {
  fixtures.locale = locale;
  fixtures.authed = authed;
  return renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { landing: dictionaries[locale] },
    children: await LandingPage(),
  }));
}

it('offers pricing, about, registration and login to visitors', async () => {
  const markup = await render('zh', false);
  for (const path of ['/pricing', '/about', '/register', '/login']) {
    expect(markup).toContain(`href="${path}"`);
  }
  expect(markup).toContain('会给出处的 AI 研究助理');
  expect(markup).toContain('暂不可用');
  expect((await generateMetadata()).title).toEqual({ absolute: 'OsbornAlpha · 会给出处的 AI 研究助理' });
});

it('offers signed-in readers a primary link to macro research', async () => {
  const markup = await render('en', true);
  expect(markup).toMatch(/<a [^>]*href="\/macro"[^>]*>Enter research<\/a>/);
  expect(markup).not.toMatch(/href="\/(register|login)"/);
  expect((await generateMetadata()).title).toEqual({ absolute: 'OsbornAlpha · An AI research assistant that shows its sources' });
});
