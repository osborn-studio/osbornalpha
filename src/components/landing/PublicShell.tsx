import type { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { getServerSupabase, serverIsSupabaseConfigured } from '@/lib/supabase/server';

export async function isPublicPageAuthed() {
  if (!serverIsSupabaseConfigured()) return false;
  const sb = await getServerSupabase();
  const { data: { user } } = await sb.auth.getUser();
  return !!user;
}

export const primary = 'inline-flex min-h-9 items-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-bg [.theme-light_&]:text-text';
export const secondary = 'inline-flex min-h-9 items-center rounded-md border border-border px-4 py-2 text-sm text-text-dim hover:border-[var(--border-active)] hover:text-text';
const link = 'rounded text-text-dim underline-offset-4 hover:text-text hover:underline';

type PublicPath = '/' | '/about' | '/pricing' | '/track-record';

export function PublicShell({ authed, locale, path, query = '', disclaimer, children }: {
  authed: boolean;
  locale: string;
  path: PublicPath;
  query?: string;
  disclaimer?: string;
  children: ReactNode;
}) {
  const t = useTranslations('landing');
  const prefix = locale === 'en' ? '/en' : '';
  const record = path === '/track-record';
  const home = prefix || '/';
  const about = `${prefix}/about`;
  const pricing = `${prefix}/pricing`;
  const englishPath = path === '/' ? '/en' : `/en${path}`;

  return (
    <div className={`min-h-screen bg-bg text-text ${record ? "[&_header_a]:inline-flex [&_header_a]:min-h-11 [&_header_a]:min-w-11 [&_header_a]:items-center [&_header_a]:justify-center" : ""}`}>
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href={home} className="text-lg font-semibold tracking-tight">OsbornAlpha</Link>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {!record && <Link href={pricing} prefetch={false} className={link}>{t('nav.pricing')}</Link>}
            <Link href={about} className={link}>{t('nav.about')}</Link>
            <div className="flex items-center gap-2 rounded-md border border-border px-2 py-1 text-xs">
              <Link href={path + query} hrefLang="zh-CN" aria-current={locale === 'zh' ? 'page' : undefined} className={locale === 'zh' ? 'font-semibold' : link}>{t('languageSwitcher.zh')}</Link>
              <span aria-hidden="true" className="text-text-dim">/</span>
              <Link href={englishPath + query} hrefLang="en" aria-current={locale === 'en' ? 'page' : undefined} className={locale === 'en' ? 'font-semibold' : link}>{t('languageSwitcher.en')}</Link>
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

      {children}

      <footer className="border-t border-border">
        <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-xs leading-relaxed text-text-dim sm:px-6">
          {disclaimer ? <p>{disclaimer}</p> : <p>{t.rich(path === '/' ? 'footer.sources' : 'footer.links', {
            about: chunks => <Link href={about} className="underline underline-offset-4">{chunks}</Link>,
            methods: chunks => <Link href="/intel/methods" className="underline underline-offset-4">{chunks}</Link>,
          })}</p>}
          {path === '/' && <p>{t('footer.disclaimer')}</p>}
        </div>
      </footer>
    </div>
  );
}
