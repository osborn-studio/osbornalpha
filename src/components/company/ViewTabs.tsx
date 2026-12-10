// src/components/company/ViewTabs.tsx
'use client';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { companyHref, VIEW_IDS, type ViewId } from '@/lib/company/client';

interface ViewTabsProps { ticker: string; view: ViewId; asOf: string | null; right?: React.ReactNode }
export function ViewTabs({ ticker, view, asOf, right }: ViewTabsProps) {
  const t = useTranslations('company.tabs');
  const tabClass = (active: boolean) => `inline-flex min-h-11 items-center border-b-2 px-3 py-2.5 text-sm no-underline hover:no-underline ${active ? 'border-accent text-accent' : 'border-transparent text-text-dim hover:text-text'}`;
  return (
    <div data-testid="company-tabs" className="flex min-w-0 flex-wrap items-end gap-x-2 border-border lg:border-b">
      <nav data-testid="company-tabs-strip" aria-label={t('ariaLabel')} className="flex min-w-0 basis-full gap-1 overflow-x-auto whitespace-nowrap border-b border-border lg:flex-1 lg:border-b-0">
        {VIEW_IDS.map(id => <Link key={id} href={companyHref(ticker, { view: id, asOf }) as never} aria-current={id === view ? 'page' : undefined} className={tabClass(id === view)}>{t(id)}</Link>)}
      </nav>
      {right && <div key={`${ticker}:${view}:${asOf}`} data-testid="company-tabs-trailing" className="flex basis-full items-end lg:contents">
        <div className="ml-auto shrink-0 pb-1.5">{right}</div>
      </div>}
    </div>
  );
}
