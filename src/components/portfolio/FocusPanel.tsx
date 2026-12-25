'use client';

import {LiveRegion} from '../research-ui/provenance/LiveRegion';
import {ProvScope} from '../research-ui/provenance/ProvScope';
import { AudienceMarker, QuoteHint, useRights } from '@/components/DataRights';
import { useLocale, useTranslations } from 'next-intl';
import { Card, Metric, Tag } from '@/components/ui';
import { KlineChart } from '@/components/KlineChart';
import { DecisionForm } from './DecisionForm';
import { TradeForm } from './TradeForm';
import { latestOpenDecision, unrealizedPnl } from '@/lib/portfolio/pnl';
import { classifyMarket, currencyCodeOfMarket, currencyOfMarket, formatPct, formatPrice, formatPriceFor, formatSignedPrice } from '@/lib/utils';
import { formatDateLocale, type AppLocale } from '@/lib/i18n/locale';
import type { Decision, Position } from '@/lib/supabase/database.types';
import type { LiveQuote } from '@/lib/hooks/useQuote';

export function FocusPanel({ ticker, quote:rawQuote, position, decisions, onChanged, loadedAt }: {
  loadedAt?:number|null;
  ticker: string;
  quote: LiveQuote | null;
  position: Position | null;
  decisions: Decision[];
  onChanged: () => void;
}) {
  const access = useRights()?.quotes;
  const t = useTranslations('portfolio');
  const locale = useLocale() as AppLocale;
  const quote=access?.allowed===false||!rawQuote||rawQuote.price<=0?null:rawQuote;
  const open = latestOpenDecision(decisions, ticker);
  const u = position ? unrealizedPnl(position, quote?.price ?? null) : null;
  const market = quote?.market ?? classifyMarket(ticker);
  const currencyCode = currencyCodeOfMarket(market);
  const currencySymbol = currencyOfMarket(market);
  const marketValue = position && quote ? position.shares * quote.price : null;

  return (
    <Card className="space-y-3">
      <LiveRegion mixed source={quote?.source} fetchedAt={quote&&loadedAt!=null?new Date(loadedAt).toISOString():quote?.fetchedAt}>
      <div className="flex items-baseline justify-between">
        <div>
          <span className="font-serif text-lg text-[var(--text)]">{quote?.name ?? ticker}</span>
          <span className="ml-2 text-xs text-[var(--text-dim)]">{ticker}</span>
          <Tag className="ml-2">{t(`focusPanel.currencyUnits.${currencyCode}`)}</Tag>
        </div>
        {quote && (
          <div className="num text-base">
            <span className={quote.change_pct >= 0 ? 'text-up' : 'text-down'}>
              {formatPriceFor(market, quote.price)} {formatPct(quote.change_pct)}
            </span>
          </div>
        )}
        <AudienceMarker access={access} />
      </div>

      {quote && <KlineChart ticker={ticker} />}

      <div data-density="data" className="grid grid-cols-1 gap-3 border-y border-[var(--border)] py-3 sm:grid-cols-3">
        <PositionMetricCard
          label={t('focusPanel.holding')}
          primaryLabel={t('focusPanel.totalMarketValue')}
          primaryValue={marketValue != null ? formatPrice(marketValue, currencySymbol) : '—'}
          secondaryLabel={t('focusPanel.holdingQuantity')}
          secondaryValue={position ? <ProvScope scope="user">{position.shares.toLocaleString(locale)}</ProvScope> : '—'}
        />
        <PositionMetricCard
          label={t('focusPanel.price')}
          primaryLabel={<>{t('focusPanel.currentPrice')}<QuoteHint /></>}
          primaryValue={quote ? formatPriceFor(market, quote.price, currencySymbol) : '—'}
          secondaryLabel={t('focusPanel.averagePrice')}
          secondaryValue={position ? <ProvScope scope="user">{formatPriceFor(market, position.avg_cost, currencySymbol)}</ProvScope> : '—'}
        />
        <PositionMetricCard
          label={t('focusPanel.positionPnl')}
          primaryLabel={t('focusPanel.pnlAmount')}
          primaryValue={u ? formatSignedPrice(u.value, currencySymbol) : '—'}
          secondaryLabel={t('focusPanel.pnlPercent')}
          secondaryValue={u ? formatPct(u.pct) : '—'}
          change={u?.value}
        />
      </div>

      </LiveRegion>
      <ProvScope scope="user"><div data-density="data" className="grid grid-cols-2 gap-[var(--row-gap)] sm:grid-cols-3">
        <Metric label={t('focusPanel.targetPrice')} value={open?.target_price ? formatPriceFor(market, open.target_price) : '—'} />
        <Metric label={t('focusPanel.stopLoss')} value={open?.stop_loss ? formatPriceFor(market, open.stop_loss) : '—'} />
        <Metric label={t('focusPanel.confidence')} value={open?.confidence != null ? `${open.confidence}%` : '—'} />
      </div></ProvScope>

      <DecisionForm ticker={ticker} onDone={onChanged} />
      <TradeForm ticker={ticker} currentPrice={quote?.price ?? null} openDecision={open} onDone={onChanged} />

      {open && (
        <div className="rounded border border-[var(--border)] bg-[var(--bg)] p-2 text-xs text-[var(--text-dim)]">
          {t('focusPanel.openDecisionPrefix')}{formatDateLocale(open.decided_at, locale)}
          {' '}{open.action === 'buy' ? t('direction.buy') : open.action === 'sell' ? t('direction.sell') : open.action}
          {open.confidence != null && t('focusPanel.confidenceInline', { pct: open.confidence })}
          {open.thesis && t('focusPanel.thesisInline', { thesis: open.thesis })}
          {open.target_price && quote ? (
            <Tag tone={quote.price >= open.target_price ? 'up' : 'accent'} className="ml-1">
              {t('focusPanel.distanceToTarget', { pct: formatPct(((open.target_price - quote.price) / quote.price) * 100) })}
            </Tag>
          ) : null}
        </div>
      )}
    </Card>
  );
}

function PositionMetricCard({ label, primaryLabel, primaryValue, secondaryLabel, secondaryValue, change }: {
  label: string;
  primaryLabel: React.ReactNode;
  primaryValue: string;
  secondaryLabel: string;
  secondaryValue: React.ReactNode;
  change?: number;
}) {
  const trendClass = change == null || change === 0
    ? 'text-[var(--text)]'
    : change > 0 ? 'text-up' : 'text-down';
  return (
    <div className="rounded border border-[var(--border)] bg-[var(--bg)] p-3">
      <div className="mb-2 text-xs font-medium text-[var(--text-dim)]">{label}</div>
      <div className="text-[10px] text-[var(--text-muted)]">{primaryLabel}</div>
      <div className={`num mt-0.5 text-lg font-semibold ${trendClass}`}>{primaryValue}</div>
      <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-[var(--border)] pt-2 text-xs">
        <span className="text-[var(--text-muted)]">{secondaryLabel}</span>
        <div className={`num ${trendClass}`}>{secondaryValue}</div>
      </div>
    </div>
  );
}
