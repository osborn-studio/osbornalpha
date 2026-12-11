import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Disclaimer } from '@/components/Disclaimer';
import { CoverageLine } from '@/components/landing/CoverageLine';
import { isPublicPageAuthed, PublicShell } from '@/components/landing/PublicShell';
import { landingDeps, readLanding } from '@/lib/public-landing/read';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('landing.about');
  return {
    title: { absolute: t('meta.title') },
    description: t('intro'),
    alternates: { canonical: '/about', languages: { 'zh-CN': '/about', en: '/en/about' } },
  };
}

const sources = ['macroSeries', 'companies', 'industries'] as const;
const rules = ['replayable', 'factJudgmentSeparation', 'missing'] as const;
const comparison = ['research', 'evidence', 'gaps'] as const;
const heading = 'text-lg font-semibold tracking-tight';

export default async function AboutPage() {
  const [authed, locale, t, { coverage }] = await Promise.all([
    isPublicPageAuthed(), getLocale(), getTranslations('landing.about'), readLanding(landingDeps),
  ]);

  return (
    <PublicShell authed={authed} locale={locale} path="/about">
      <main className="mx-auto max-w-6xl space-y-10 px-4 py-10 sm:px-6 lg:py-16">
        <div className="space-y-4">
          <h1 className="text-4xl font-semibold tracking-tight">OsbornAlpha</h1>
          <p className="max-w-prose text-base leading-relaxed text-text-dim">{t('intro')}</p>
        </div>

        <section className="space-y-4">
          <h2 className={heading}>{t('rules.heading')}</h2>
          <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-text-dim">
            {rules.map(rule => <li key={rule}>{t(`rules.${rule}`)}</li>)}
          </ol>
        </section>

        <section className="space-y-4">
          <h2 className={heading}>{t('sources.heading')}</h2>
          <ul className="divide-y divide-border rounded-md border border-border bg-bg-elevated">
            {sources.map(kind => (
              <li key={kind} className="space-y-1 px-4 py-3">
                <p className="text-sm">{t(`sources.${kind}`)}</p>
                <CoverageLine kind={kind} coverage={coverage[kind]} />
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4">
          <h2 id="about-comparison" className={heading}>{t('comparison.heading')}</h2>
          <div className="rounded-md border border-border bg-bg-elevated">
            <table aria-labelledby="about-comparison" className="w-full table-fixed text-left text-sm leading-relaxed">
              <thead>
                <tr className="text-text-dim">
                  <th scope="col" className="px-4 py-3 font-semibold">{t('comparison.is')}</th>
                  <th scope="col" className="px-4 py-3 font-semibold">{t('comparison.isNot')}</th>
                </tr>
              </thead>
              <tbody>
                {comparison.map(row => (
                  <tr key={row} className="border-t border-border">
                    <td className="px-4 py-3 align-top">{t(`comparison.${row}.is`)}</td>
                    <td className="px-4 py-3 align-top">{t(`comparison.${row}.isNot`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <Disclaimer className="rounded-md" />
      </main>
    </PublicShell>
  );
}
