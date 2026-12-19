import {citationsEnabled} from '@/lib/copilot/citation/prompt';
import { getTranslations } from 'next-intl/server';
import { CopilotClient } from './CopilotClient';
import { MethodsAndTools } from './MethodsAndTools';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getTranslations('market.copilot');
  return { title: t('pageTitle') };
}

type SearchParams = { ticker?: string | string[]; method?: string | string[]; q?: string | string[] };

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CopilotPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await searchParams;
  const ticker = first(query.ticker);
  const question = first(query.q);
  const method = first(query.method);
  return (
    <div className="space-y-4">
      <CopilotClient
        key={JSON.stringify([ticker, question, method])}
        initialTicker={ticker ?? ''}
        initialQuestion={question ?? ''}
        methodId={method}
        withCitations={citationsEnabled()}
        showRecentOutputs
      />
      <MethodsAndTools />
    </div>
  );
}
