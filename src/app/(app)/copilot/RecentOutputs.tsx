'use client';

import {AnswerWithProvenance} from './AnswerWithProvenance';
import {isAnnotatedOutput} from '@/lib/copilot/citation/events';
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { displayMethodReport, localizeArtifact } from '@/lib/agent/methods/registry';

interface Artifact {
  id: string;
  skill_id: string;
  title: string;
  content_md: string;
  created_at: string;
  params?:{citations?:unknown};
}

export function RecentOutputs({ revision = 0,withCitations=false }: { revision?: number;withCitations?:boolean }) {
  const rights = useTranslations('common.rights');
  const t = useTranslations('market.copilot.recentOutputs');
  const locale = useLocale();
  const [state, setState] = useState<{ artifacts: Artifact[] } | { error: true } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/artifacts?limit=20')
      .then(async (response) => {
        if (!response.ok) throw new Error('Artifacts unavailable');
        return response.json() as Promise<{ artifacts: Artifact[] }>;
      })
      .then(({ artifacts }) => {
        if (!Array.isArray(artifacts)) throw new Error('Invalid artifacts response');
        if (!cancelled) setState({ artifacts });
      })
      .catch(() => { if (!cancelled) setState({ error: true }); });
    return () => { cancelled = true; };
  }, [revision]);

  return (
    <section aria-labelledby="recent-outputs-heading" className="min-w-0 rounded-md border border-border bg-bg-elevated p-4">
      <h2 id="recent-outputs-heading" className="mb-3 text-lg font-semibold">{t('heading')}</h2>
      <div aria-live="polite">
        {!state && <p className="text-sm text-text-dim">{t('loading')}</p>}
        {state && 'error' in state && <p className="text-sm text-down">{t('loadFailed')}</p>}
        {state && 'artifacts' in state && (state.artifacts.length === 0
          ? <p className="text-sm text-text-dim">{t('empty')}</p>
          : <ul className="space-y-2">
              {state.artifacts.map((artifact) => {
                const { title, methodName } = localizeArtifact(artifact, locale);
                const output=withCitations&&artifact.params?.citations;
                const date = artifact.created_at.slice(0, 10);
                return (
                  <li key={artifact.id} className="rounded-md border border-border bg-bg-card">
                    <details>
                      <summary className="cursor-pointer break-words px-3 py-2 text-sm">
                        <span className="font-medium">{title}</span>
                        <span className="ml-2 inline-flex flex-wrap gap-x-2 text-xs text-text-dim">
                          <span>{methodName ?? t('unknownMethod')}</span>
                          <time className="font-mono tabular-nums" dateTime={date}>{date}</time>
                        </span>
                      </summary>
                      {isAnnotatedOutput(output,artifact.content_md)
                        ? <div className="p-3"><AnswerWithProvenance {...output}/></div>
                        : <pre className="whitespace-pre-wrap break-words border-t border-border px-3 py-2 font-sans text-sm text-text-dim">
                        {displayMethodReport(artifact.skill_id, artifact.content_md)}
                      </pre>}
                      <p className="px-3 pb-2 text-xs text-text-dim">{rights('assistant')}</p>
                    </details>
                  </li>
                );
              })}
            </ul>)}
      </div>
    </section>
  );
}
