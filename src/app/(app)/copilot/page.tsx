import { getTranslations } from 'next-intl/server';
import { UsageToday } from '@/components/UsageToday';
import { CopilotClient } from './CopilotClient';
import { MethodsAndTools } from './MethodsAndTools';
import { SourceNotice } from './SourceNotice';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('market.copilot');
  return { title: t('pageTitle') };
}

export default async function CopilotPage({ searchParams }: { searchParams: Promise<{ ticker?: string; method?: string; q?: string }> }) {
  const [query, t] = await Promise.all([searchParams, getTranslations('market.copilot')]);
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t('pageTitle')}</h1>
        <div className="min-w-0 space-y-1 sm:min-w-60">
          <h2 className="text-sm font-semibold text-text-dim">{t('usageHeading')}</h2>
          <UsageToday />
        </div>
      </header>
      <SourceNotice />
      <CopilotClient
        key={JSON.stringify([query.ticker, query.q, query.method])}
        initialTicker={query.ticker ?? ''}
        initialQuestion={query.q ?? ''}
        methodId={query.method}
        showRecentOutputs
      />
      <MethodsAndTools />
    </div>
  );
}
