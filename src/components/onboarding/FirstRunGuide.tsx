'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

const controlClass = 'inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm text-text hover:border-[var(--border-active)]';

export function FirstRunGuide({ dismissedAt }: { dismissedAt: string | null }) {
  const t = useTranslations('common.onboarding');
  const search = useSearchParams();
  const [dismissed, setDismissed] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  if (dismissedAt !== null || dismissed) return null;

  const tab = search.get('tab');
  const region = search.get('region') === 'CN' ? 'CN' : 'US';
  const stageHref = tab && tab !== 'overview' ? `/macro?region=${region}&tab=overview#macro-stage` : '#macro-stage';
  const steps = [
    { key: 'stage', href: stageHref },
    { key: 'industry', href: '/intel/industries' },
    { key: 'company', href: '/intel/companies' },
  ] as const;

  async function dismiss() {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch('/api/onboarding/dismiss', { method: 'POST' });
      if (response.ok) setDismissed(true);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="first-run-heading" className="mb-3 space-y-3 rounded-md border border-[var(--border-active)] bg-bg-elevated p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="first-run-heading" className="text-sm font-semibold text-text">{t('heading')}</h2>
        <button type="button" disabled={pending} onClick={dismiss} className={controlClass}>{t('dismiss')}</button>
      </div>
      <ol className="grid list-decimal gap-3 ps-5 md:grid-cols-3 md:gap-6">
        {steps.map(({ key, href }) => (
          <li key={key} className="text-sm">
            <div className="flex h-full flex-col items-start gap-2">
              <h3 className="font-semibold text-text">{t(`${key}.title`)}</h3>
              <p className="flex-1 text-text-dim">{t(`${key}.description`)}</p>
              <Link href={href} className={controlClass}>{t(`${key}.action`)}</Link>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-xs text-text-dim">{t('note')}</p>
      {failed && <p role="status" className="text-sm text-text">{t('dismissFailed')}</p>}
    </section>
  );
}
