import type { Metadata } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { CoverageLine } from '@/components/landing/CoverageLine';
import { FigureWithSource } from '@/components/landing/FigureWithSource';
import { MarkCard } from '@/components/research-ui/MarkCard';
import { landingDeps, readLanding } from '@/lib/public-landing/read';
import { getServerSupabase, serverIsSupabaseConfigured } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing.meta');
  return {
    title: { absolute: t('title') },
    description: t('description'),
    alternates: {
      canonical: '/',
      languages: { 'zh-CN': '/', en: '/en' },
    },
  };
}

async function isAuthed() {
  if (!serverIsSupabaseConfigured()) return false;
  const sb = await getServerSupabase();
  const { data: { user } } = await sb.auth.getUser();
  return !!user;
}

const chain = ['macroSeries', 'industries', 'companies'] as const;
const rules = ['sources', 'judgments', 'missing'] as const;
const scopes = [
  { key: 'have', items: ['company', 'macro', 'industry', 'decisions'] },
  { key: 'notHave', items: ['assistant', 'china', 'hongKong', 'research'] },
] as const;
const primary = 'inline-flex min-h-9 items-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-bg [.theme-light_&]:text-text';
const secondary = 'inline-flex min-h-9 items-center rounded-md border border-border px-4 py-2 text-sm text-text-dim hover:border-[var(--border-active)] hover:text-text';
const link = 'rounded text-text-dim underline-offset-4 hover:text-text hover:underline';
const heading = 'text-lg font-semibold tracking-tight';
const body = 'text-sm leading-relaxed text-text-dim';

export default async function LandingPage() {
  const [authed, t, locale, { figure, coverage }] = await Promise.all([
    isAuthed(), getTranslations('landing'), getLocale(), readLanding(landingDeps),
  ]);
  const about = locale === 'en' ? '/en/about' : '/about';

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href={locale === 'en' ? '/en' : '/'} className="text-lg font-semibold tracking-tight">OsbornAlpha</Link>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Link href="/pricing" prefetch={false} className={link}>{t('nav.pricing')}</Link>
            <Link href={about} className={link}>{t('nav.about')}</Link>
            <div className="flex items-center gap-2 rounded-md border border-border px-2 py-1 text-xs">
              <Link href="/" hrefLang="zh-CN" aria-current={locale === 'zh' ? 'page' : undefined} className={locale === 'zh' ? 'font-semibold' : link}>{t('languageSwitcher.zh')}</Link>
              <span aria-hidden="true" className="text-text-dim">/</span>
              <Link href="/en" hrefLang="en" aria-current={locale === 'en' ? 'page' : undefined} className={locale === 'en' ? 'font-semibold' : link}>{t('languageSwitcher.en')}</Link>
            </div>
            {authed ? (
              <Link href="/macro" className={primary}>{t('nav.enterResearch')}</Link>
            ) : (
              <>
                <Link href="/login" className={link}>{t('nav.login')}</Link>
                <Link href="/register" className={primary}>{t('nav.register')}</Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-12 px-4 py-10 sm:px-6 lg:space-y-16 lg:py-16">
        <section className="grid items-start gap-8 lg:grid-cols-2 lg:items-center lg:gap-12">
          <div className="min-w-0">
            <h1 className="break-words text-[clamp(2.5rem,5vw,4rem)] font-semibold leading-[1.05] tracking-tight">{t('hero.title')}</h1>
            <p className="mt-5 max-w-prose text-base leading-relaxed text-text-dim">{t('hero.subtitle')}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {authed ? (
                <Link href="/macro" className={primary}>{t('nav.enterResearch')}</Link>
              ) : (
                <>
                  <Link href="/register" className={primary}>{t('hero.register')}</Link>
                  <Link href="/login" className={secondary}>{t('nav.login')}</Link>
                </>
              )}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-text-dim">{t('hero.note')}</p>
          </div>
          <FigureWithSource figure={figure} />
        </section>

        <section className="space-y-4">
          <h2 className={heading}>{t('chain.heading')}</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {chain.map(key => (
              <MarkCard key={key} kind="fact">
                <h3 className="font-semibold">{t(`chain.${key}.title`)}</h3>
                <p className={body}>{t(`chain.${key}.body`)}</p>
                <CoverageLine kind={key} coverage={coverage[key]} />
              </MarkCard>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className={heading}>{t('rules.heading')}</h2>
          <div className="grid gap-3 md:grid-cols-3">
            {rules.map(key => (
              <MarkCard key={key} kind="fact">
                <h3 className="font-semibold">{t(`rules.${key}.title`)}</h3>
                <p className={body}>{t(`rules.${key}.body`)}</p>
              </MarkCard>
            ))}
          </div>
        </section>

        <section className="space-y-3 rounded-md border border-[var(--border-active)] bg-bg-elevated p-4">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className={heading}>{t('assistant.heading')}</h2>
            <span className="rounded border border-[var(--border-active)] px-2 py-1 text-xs text-text-dim">{t('assistant.chip')}</span>
          </div>
          <p className={body}>{t('assistant.body')}</p>
          <p className="border-t border-border pt-3 text-sm leading-relaxed">{t('assistant.limit')}</p>
        </section>

        <div className="grid gap-3 md:grid-cols-2">
          {scopes.map(({ key, items }) => (
            <MarkCard key={key} kind="fact">
              <h2 className={heading}>{t(`${key}.heading`)}</h2>
              <ul className={`list-disc space-y-2 pl-5 ${body}`}>
                {items.map(item => <li key={item}>{t(`${key}.items.${item}`)}</li>)}
              </ul>
            </MarkCard>
          ))}
        </div>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-border bg-bg-elevated p-4">
          <div className="space-y-2">
            <h2 className={heading}>{t('pricing.heading')}</h2>
            <p className={body}>{t('pricing.body')}</p>
          </div>
          <Link href="/pricing" prefetch={false} className={secondary}>{t('pricing.link')}</Link>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-xs leading-relaxed text-text-dim sm:px-6">
          <p>{t.rich('footer.sources', {
            about: chunks => <Link href={about} className="underline underline-offset-4">{chunks}</Link>,
            methods: chunks => <Link href="/intel/methods" className="underline underline-offset-4">{chunks}</Link>,
          })}</p>
          <p>{t('footer.disclaimer')}</p>
        </div>
      </footer>
    </div>
  );
}
