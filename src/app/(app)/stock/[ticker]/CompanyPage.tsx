// src/app/(app)/stock/[ticker]/CompanyPage.tsx
'use client';
// Company page client shell (plan 2026-11-06 Task 11; spec §5.1, §5.2, §5.7, §5.9, §5.10):
// header, stream switch, tabs by ?view=, asOf replay bar, and special states.
// Fact views: statements (Task 12), metrics / filings / overview / judgments (Task 13).
import { AudienceMarker, Unavailable, useRights } from '@/components/DataRights';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ResearchFooter } from '@/components/research-ui';
import { companySources } from '@/components/company/company-sources';
import { useQuote } from '@/lib/hooks/useQuote';
import { JUDGMENTS_FLAG, type ViewId } from '@/lib/company/client';
import type { CompanyPageData } from '@/lib/company/page-data';
import { CompanyHeader } from '@/components/company/CompanyHeader';
import { ViewTabs } from '@/components/company/ViewTabs';
import { ReplayBar, ReplayOpener } from '@/components/company/ReplayBar';
import { DrawerHost } from '@/components/company/DrawerHost';
import type { FocusTarget } from '@/components/company/focus-target';
import { StatementsView } from '@/components/company/StatementsView';
import { MetricsView } from '@/components/company/MetricsView';
import { FilingsView } from '@/components/company/FilingsView';
import { OverviewView } from '@/components/company/OverviewView';
import { JudgmentsView } from '@/components/company/JudgmentsView';
import { ErrorCard, FactStateCallout } from '@/components/company/StateCallout';
import { CompanyTrackingView } from '@/components/company/tracking/CompanyTrackingView';
// FOREIGN ↓ library reports on the company overview (spec §9.4)
import { LibraryReportsBlock } from '@/app/(app)/intel/foreign-research/components/LibraryReportsBlock';
// FOREIGN ↑

export interface CompanyPageProps {
  foreignPublic: boolean; data: CompanyPageData; view: ViewId; asOf: string | null; highlight: string | null; focus?: FocusTarget | null; isAdmin: boolean; locale: 'zh' | 'en';
}

export function CompanyPage(props: CompanyPageProps) {
  const { data } = props;
  const rights = useRights();
  const cn = data.market === 'CN' || (!data.market && /\.(SH|SZ|BJ)$/i.test(data.ticker));
  const ts = useTranslations('market.stock');
  const t = useTranslations('company.states');
  // Unknown vs "quote but no issuer" (spec §5.7) needs the quote endpoint only when resolve found nothing.
  const quote = useQuote(rights?.quotes.allowed === false || data.issuer || data.errorCode ? null : data.ticker);

  if (data.errorCode) {
    return <ErrorCard message={data.errorCode === 'ambiguous_ticker' ? t('ambiguous') : t('internal')} onRetry={() => window.location.reload()} />;
  }
  if (cn && rights && !rights.cnFacts.allowed) {
    return <div className="flex flex-col gap-4">
      <CompanyHeader hideFacts data={data} view={props.view} asOf={null} locale={props.locale} foreignPublic={props.foreignPublic} />
      {!rights.quotes.allowed && <Unavailable kind="quotes" access={rights.quotes} />}
      <Unavailable kind="market" access={rights.cnFacts} />
    </div>;
  }
  if (!data.issuer && rights?.quotes.allowed !== false) {
    if (quote.loading) return <div className="card-base py-10 text-center text-sm text-text-dim">{ts('loadingQuote', { ticker: data.ticker })}</div>;
    if (!quote.data) {
      const key = quote.notFound ? 'notFound' : 'unavailable';
      return (
        <div className="card-base text-center">
          <h2 className="mb-2 text-lg font-bold">{ts(`${key}.title`, { ticker: data.ticker })}</h2>
          <p>{ts(`${key}.bodyPrefix`)}<Link href="/">{ts('notFound.home')}</Link>{ts('notFound.or')}<Link href="/watchlist">{ts('notFound.watchlist')}</Link></p>
        </div>
      );
    }
  }
  return <CompanyShell {...props} />;
}

function CompanyShell({ data, view, asOf, highlight, focus = null, isAdmin, locale, foreignPublic }: CompanyPageProps) {
  const rights = useRights();
  const ticker = data.publicTicker ?? data.ticker;
  const issuer = data.issuer;
  // Admin unredacted view toggle (statements): lifted so drawers and the copied query use the grid's access mode.
  const [adminView, setAdminView] = useState(false);
  const extra = view === 'statements' && highlight ? { highlight } : undefined;

  function renderBody() {
    if (view === 'tracking') {
      if (issuer && data.market) return <CompanyTrackingView issuerId={issuer.issuer_id} ticker={ticker} market={data.market} asOf={asOf} />;
      return <FactStateCallout state={issuer ? (data.factState === 'ok' ? 'no_facts' : data.factState as 'no_issuer' | 'no_facts' | 'hk_pending') : 'no_issuer'} isAdmin={isAdmin} />;
    }
    return renderFactView();
  }

  // ---- Task 13: final fact-view routing (spec §5.1, §5.7, §5.10). ----
  function renderFactView() {
    // F4 flag on but no issuer (quote-only security): there is no subject to ask F4 about, so show the fact-state callout, not "F4 not live".
    if (view === 'judgments' && JUDGMENTS_FLAG && !issuer) return <FactStateCallout state="no_issuer" isAdmin={isAdmin} />;
    if (view === 'judgments') return <JudgmentsView issuerId={issuer?.issuer_id ?? null} asOf={asOf} />;
    if (data.factState !== 'ok' || !data.market) {
      return <FactStateCallout state={data.factState === 'ok' ? 'no_facts' : data.factState as 'no_issuer' | 'no_facts' | 'hk_pending'} isAdmin={isAdmin} />;
    }
    switch (view) {
      case 'statements': return <StatementsView ticker={ticker} asOf={asOf} isAdmin={isAdmin} adminView={isAdmin && adminView} onAdminView={setAdminView} highlight={highlight} focus={focus} />;
      case 'metrics': return <MetricsView ticker={ticker} market={data.market} asOf={asOf} />;
      case 'filings': return <FilingsView ticker={ticker} market={data.market} asOf={asOf} />;
      default: return <OverviewView ticker={ticker} market={data.market} asOf={asOf} />;
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <CompanyHeader data={data} view={view} asOf={asOf} locale={locale} foreignPublic={foreignPublic} />
      {rights?.quotes.allowed === false && <Unavailable kind="quotes" access={rights.quotes} />}
      {asOf && <ReplayBar ticker={ticker} view={view} asOf={asOf} extra={extra} />}
      <ViewTabs ticker={ticker} view={view} asOf={asOf} right={<div className="flex items-center gap-2">{!asOf && <ReplayOpener ticker={ticker} view={view} />}{data.market === 'CN' && <AudienceMarker access={rights?.cnFacts} />}</div>} />
      <DrawerHost ticker={ticker} asOf={asOf} admin={isAdmin && adminView && view === 'statements'}>
        <div>{renderBody()}</div>
        {/* FOREIGN ↓ current library reports appear below the overview, outside historical replay */}
        {view === 'overview' && !asOf && <div className="mt-5"><LibraryReportsBlock ticker={ticker} /></div>}
        {/* FOREIGN ↑ */}
      </DrawerHost>
      <ResearchFooter sources={companySources(data.market, ticker)} methodsHref="/intel/methods" />
    </div>
  );
}
