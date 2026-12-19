'use client';

import {LiveRegion} from '@/components/research-ui/provenance/LiveRegion';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button, Panel, Tag } from '@/components/ui';
import { buttonClasses } from '@/components/ui/variants';
import { formatPct } from '@/lib/utils';
import { fetchProfiles, refreshScores, type ProfileWithSummary } from '@/lib/hooks/useAnalyst';
import { AnalystDisclaimer } from '@/components/analyst/AnalystDisclaimer';
import { ProfileForm } from '@/components/analyst/ProfileForm';
import { RecommendationForm } from '@/components/analyst/RecommendationForm';

export function AnalystOverviewClient({ canViewGroupReport }: { canViewGroupReport: boolean }) {
  const t = useTranslations('analyst');
  const [readAt,setReadAt]=useState<string>();
  const [profiles, setProfiles] = useState<ProfileWithSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const { profiles } = await fetchProfiles();
      setReadAt(new Date().toISOString());
      setProfiles(profiles);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setProfiles((p) => p ?? []);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function refresh() {
    setRefreshing(true); setRefreshMsg(null);
    try {
      const r = await refreshScores();
      // Name each non-zero skip reason, e.g. "Scored 0, skipped 6 (price data unavailable: 6)".
      const reasons = (['price_unavailable', 'too_recent', 'before_window'] as const)
        .filter((k) => (r.reasons?.[k] ?? 0) > 0)
        .map((k) => t(`scores.skipReasons.${k}`, { n: r.reasons[k] }));
      const detail = reasons.length ? t('scores.skipDetail', { reasons: reasons.join(t('scores.reasonSeparator')) }) : '';
      setRefreshMsg({ ok: true, text: t('scores.result', { scored: r.scored, skipped: r.skipped }) + detail });
      await load();
    } catch (e) {
      setRefreshMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally { setRefreshing(false); }
  }

  return (
    <div className="space-y-4 p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{t('title')}</h1>
          <p className="mt-1 max-w-3xl text-sm text-[var(--text-dim)]">{t('subtitle')}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap gap-2">
            {canViewGroupReport && <Link href="/analyst/report" className={buttonClasses('primary','sm')}>{t('report.title')}</Link>}
            <Button size="sm" variant="secondary" onClick={refresh} disabled={refreshing}>{refreshing ? t('scores.refreshing') : t('scores.refresh')}</Button>
          </div>
          {refreshMsg && <span className={`text-xs ${refreshMsg.ok ? 'text-[var(--text-dim)]' : 'text-[var(--down)]'}`}>{refreshMsg.text}</span>}
        </div>
      </header>

      {error && <p className="text-sm text-[var(--down)]">{t('common.error', { message: error })}</p>}
      {profiles === null ? (
        <p className="text-sm text-[var(--text-dim)]">{t('common.loading')}</p>
      ) : error && profiles.length === 0 ? null : (
        <Panel title={t('profiles.title', { count: profiles.length })}>
          {profiles.length === 0 ? (
            <p className="text-sm text-[var(--text-dim)]">{t('profiles.empty')}</p>
          ) : (
            <LiveRegion fetchedAt={readAt}><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {profiles.map((p) => (
                <Link key={p.id} href={`/analyst/${p.id}`} className="rounded-md border border-[var(--border)] p-3 hover:border-[var(--accent)]">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{p.is_self ? t('profiles.self') : p.display_name}</span>
                    <Tag tone={p.kind === 'agent' ? 'accent' : 'neutral'}>{t(`kind.${p.kind}`)}</Tag>
                  </div>
                  <dl className="num mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <dt className="text-[var(--text-dim)]">{t('profiles.recommendations')}</dt><dd>{p.summary.recommendations}</dd>
                    <dt className="text-[var(--text-dim)]">{t('profiles.hitRate')}</dt><dd>{p.summary.hit_rate === null ? '—' : `${formatPct(p.summary.hit_rate, false)} · ${t('common.n', { n: p.summary.scorable })}`}</dd>
                    <dt className="text-[var(--text-dim)]">{t('profiles.avgScore')}</dt><dd>{p.summary.avg_score === null ? '—' : p.summary.avg_score.toFixed(1)}</dd>
                    <dt className="text-[var(--text-dim)]">{t('profiles.openPositions')}</dt><dd>{p.summary.open_positions}</dd>
                  </dl>
                  <div className="mt-2 text-xs text-accent">{t('profiles.view')}</div>
                </Link>
              ))}
            </div></LiveRegion>
          )}
        </Panel>
      )}

      {profiles && profiles.length > 0 && <RecommendationForm profiles={profiles} onCreated={load} />}
      <ProfileForm onCreated={load} />
      <AnalystDisclaimer />
    </div>
  );
}
