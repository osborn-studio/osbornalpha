import type { Metadata } from 'next';
import Link from 'next/link';
import { getLocale, getTranslations } from 'next-intl/server';
import { isPublicPageAuthed, primary, PublicShell, secondary } from '@/components/landing/PublicShell';
import { proPriceDisplay, publicLimitRows } from '@/lib/billing/public-limits';
import { readTopicsPublicEnabled } from '@/lib/topics/public-flag';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing.pricingPage');
  return {
    title: { absolute: t('meta.title') },
    description: t('intro'),
    alternates: { canonical: '/pricing', languages: { 'zh-CN': '/pricing', en: '/en/pricing' } },
  };
}

const card = 'flex flex-col gap-4 rounded-md border border-border bg-bg-elevated p-5';
const heading = 'text-lg font-semibold tracking-tight';
const body = 'text-sm leading-relaxed text-text-dim';

export default async function PricingPage() {
  const [authed, locale, t, topicsOpen] = await Promise.all([
    isPublicPageAuthed(), getLocale(), getTranslations('landing.pricingPage'), readTopicsPublicEnabled(),
  ]);
  const limits = publicLimitRows({ topicsOpen });
  const [assistant] = limits;
  const price = proPriceDisplay(process.env, locale === 'en' ? 'en' : 'zh');
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();

  return (
    <PublicShell authed={authed} locale={locale} path="/pricing">
      <main className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6 lg:py-16">
        <div className="space-y-4">
          <h1 className="text-4xl font-semibold tracking-tight">{t('heading')}</h1>
          <p className="max-w-prose text-base leading-relaxed text-text-dim">{t('intro')}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <article className={card}>
            <h2 className={heading}>{t('free.name')}</h2>
            <p className="text-2xl font-semibold tabular-nums">{t('free.price')}</p>
            <ul className={`flex-1 list-disc space-y-2 pl-5 ${body}`}>
              <li>{t('free.research')}</li>
              <li>{t('free.workspace')}</li>
              <li>{t('assistant', { n: assistant.free })}</li>
            </ul>
            <Link href="/register" className={`${secondary} self-start`}>{t('free.action')}</Link>
          </article>

          <article className={card}>
            <h2 className={heading}>{t('pro.name')}</h2>
            {price ? (
              <p className="text-2xl font-semibold tabular-nums">{t('pro.price', { price })}</p>
            ) : (
              <p className="break-words text-base font-medium">
                {email ? t('pro.inviteContact', { email }) : t('pro.invite')}
              </p>
            )}
            <ul className={`flex-1 list-disc space-y-2 pl-5 ${body}`}>
              <li>{t('pro.research')}</li>
              <li>{t('assistant', { n: assistant.pro })}</li>
              <li>{t('pro.subscription')}</li>
            </ul>
            {price && (
              <Link href={authed ? '/settings' : '/login?next=%2Fsettings'} className={`${primary} self-start`}>
                {t('pro.action')}
              </Link>
            )}
          </article>
        </div>

        <section className="space-y-4">
          <h2 id="pricing-limits" className={heading}>{t('limits.heading')}</h2>
          <div className="rounded-md border border-border bg-bg-elevated">
            <table aria-labelledby="pricing-limits" aria-describedby="pricing-limits-note" className="w-full text-sm leading-relaxed">
              <thead className="text-text-dim">
                <tr>
                  <td />
                  <th scope="col" className="px-3 py-3 text-right font-semibold">{t('free.name')}</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">{t('pro.name')}</th>
                </tr>
              </thead>
              <tbody>
                {limits.map(row => (
                  <tr key={row.feature} className="border-t border-border">
                    <th scope="row" className="px-4 py-3 text-left font-medium">{t(`limits.${row.feature}`)}</th>
                    <td className="px-3 py-3 text-right tabular-nums">{row.free}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{row.pro}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p id="pricing-limits-note" className={body}>{t('limits.note')}</p>
        </section>

        <p className={body}>{t('closing')}</p>
      </main>
    </PublicShell>
  );
}
