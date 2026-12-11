import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en/landing.json';
import zh from '../../../messages/zh/landing.json';
import { PLAN_LIMITS } from '@/lib/billing/quota';
import PricingPage, { generateMetadata } from './page';

const { request } = vi.hoisted(() => ({
  request: { locale: 'zh' as 'zh' | 'en', authed: false, topicsOpen: false },
}));
const catalogs = { en, zh };

vi.mock('next-intl/server', () => ({
  getLocale: async () => request.locale,
  getTranslations: async (namespace: 'landing' | 'landing.pricingPage') =>
    createTranslator({ locale: request.locale, messages: { landing: catalogs[request.locale] }, namespace }),
}));
vi.mock('@/lib/topics/public-flag', () => ({ readTopicsPublicEnabled: async () => request.topicsOpen }));
vi.mock('@/lib/supabase/server', () => ({
  serverIsSupabaseConfigured: () => true,
  getServerSupabase: async () => ({
    auth: { getUser: async () => ({ data: { user: request.authed ? { id: 'signed-in' } : null } }) },
  }),
}));

beforeEach(() => {
  request.authed = false;
  request.topicsOpen = false;
  vi.stubEnv('NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH', undefined);
  vi.stubEnv('NEXT_PUBLIC_PRO_PRICE_DISPLAY_EN', undefined);
  vi.stubEnv('NEXT_PUBLIC_CONTACT_EMAIL', undefined);
});
afterEach(() => vi.unstubAllEnvs());

async function renderPricing(locale: 'zh' | 'en') {
  request.locale = locale;
  const markup = renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale, timeZone: 'UTC', messages: { landing: catalogs[locale] }, children: await PricingPage(),
  }));
  const pro = markup.match(/<article[^>]*>(?:(?!<\/article>)[\s\S])*?<h2[^>]*>Pro<\/h2>[\s\S]*?<\/article>/)?.[0];
  expect(pro).toBeDefined();
  return { markup, pro };
}

it.each([
  { locale: 'zh', meta: '定价 · OsbornAlpha', heading: '定价', price: '¥0', invitation: '邀请制',
    intro: '两档看到的研究链内容完全相同。差别只在 AI 功能的每日次数。', contact: '联系我们' },
  { locale: 'en', meta: 'Pricing · OsbornAlpha', heading: 'Pricing', price: '$0', invitation: 'By invitation',
    intro: 'Both plans see exactly the same research. They differ only in daily AI usage.', contact: 'Contact us' },
] as const)('renders the localized $locale first sentence and invitation when one price is missing', async ({
  locale, meta, heading, price, invitation, intro, contact,
}) => {
  vi.stubEnv('NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH', '¥88');
  const { markup, pro } = await renderPricing(locale);
  expect((await generateMetadata()).title).toEqual({ absolute: meta });
  expect(markup).toMatch(new RegExp(`<h1[^>]*>${heading}</h1><p[^>]*>`));
  expect(markup).toContain(intro);
  expect(markup).toContain(locale === 'en' ? 'Macro explanations' : '宏观解读');
  expect(markup).toContain(price);
  expect(pro).toContain(invitation);
  expect(pro).not.toMatch(/¥|\$|<a\b/);
  expect(pro).not.toContain(contact);
});

it('shows the configured contact address as plain text without an upgrade link', async () => {
  vi.stubEnv('NEXT_PUBLIC_CONTACT_EMAIL', 'contact@example.test');
  const { pro } = await renderPricing('en');
  expect(pro).toContain('By invitation — Contact us: contact@example.test');
  expect(pro).not.toContain('href=');
});

it('shows the localized configured price and routes upgrades through login or settings', async () => {
  vi.stubEnv('NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH', '¥88');
  vi.stubEnv('NEXT_PUBLIC_PRO_PRICE_DISPLAY_EN', '$12');
  vi.stubEnv('NEXT_PUBLIC_CONTACT_EMAIL', 'contact@example.test');
  const signedOut = await renderPricing('en');
  expect(signedOut.pro).toContain('$12 / month');
  expect(signedOut.pro).toMatch(/href="\/login\?next=%2Fsettings"[^>]*>Log in to upgrade/);
  expect(signedOut.pro).not.toContain('contact@example.test');
  request.authed = true;
  const signedIn = await renderPricing('zh');
  expect(signedIn.pro).toContain('¥88 / 月');
  expect(signedIn.pro).toMatch(/href="\/settings"[^>]*>登录后升级/);
});

it('renders card and table limits from quota and lists topic summaries only when public', async () => {
  const { markup } = await renderPricing('en');
  expect(markup).toContain(`Assistant: ${PLAN_LIMITS.free.copilot} requests a day`);
  expect(markup).toContain(`Assistant: ${PLAN_LIMITS.pro.copilot} requests a day`);
  expect(markup).not.toContain('Topic summaries');

  request.topicsOpen = true;
  const { markup: withTopics } = await renderPricing('en');
  const body = withTopics.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0];
  expect(body?.match(/<tr\b/g)).toHaveLength(3);
  expect(body).toMatch(new RegExp(`Assistant requests</th><td[^>]*>${PLAN_LIMITS.free.copilot}</td><td[^>]*>${PLAN_LIMITS.pro.copilot}</td>`));
  expect(body).toMatch(new RegExp(`Macro explanations</th><td[^>]*>${PLAN_LIMITS.free.perspectives}</td><td[^>]*>${PLAN_LIMITS.pro.perspectives}</td>`));
  expect(body).toMatch(new RegExp(`Topic summaries</th><td[^>]*>${PLAN_LIMITS.free.topic_summary}</td><td[^>]*>${PLAN_LIMITS.pro.topic_summary}</td>`));
});
