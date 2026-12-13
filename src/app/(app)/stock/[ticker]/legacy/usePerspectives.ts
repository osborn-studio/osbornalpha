'use client';

import { useEffect, useState } from 'react';
import type { QuotaNoticeProps } from '@/components/QuotaNotice';

// ─── Perspectives ───
export interface PerspectiveRow {
  persona: string;
  name: string;
  stance: 'bullish' | 'neutral' | 'bearish';
  confidence: number;
  summary: string;
  cites: string[];
}
export interface PerspectivesState {
  perspectives: PerspectiveRow[];
  source: string | null;
  meta: any;
  loading: boolean;
  error: string | null;
  /** Present for count or platform-cost exhaustion — render <QuotaNotice {...quota} />. */
  quota: QuotaNoticeProps | null;
}

export function usePerspectives(ticker: string | null, autoLoad = false): PerspectivesState & { refetch: () => void } {
  const [state, setState] = useState<PerspectivesState>({
    perspectives: [], source: null, meta: null, loading: false, error: null, quota: null,
  });

  const fetcher = (t: string) => {
    let cancelled = false;
    setState((prev) => ({ ...prev, loading: true, error: null }));
    fetch(`/api/perspectives/${encodeURIComponent(t)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        setState({
          perspectives: data.perspectives || [],
          source: data.source,
          meta: data.meta,
          loading: false,
          error: data.error || null,
          quota: data.quota || null,
        });
      })
      .catch((err: any) => {
        if (cancelled) return;
        setState({ perspectives: [], source: null, meta: null, loading: false, error: err?.message, quota: null });
      });
    return () => { cancelled = true; };
  };

  useEffect(() => {
    if (!ticker || !autoLoad) {
      setState({ perspectives: [], source: null, meta: null, loading: false, error: null, quota: null });
      return;
    }
    return fetcher(ticker);
  }, [ticker, autoLoad]);

  return {
    ...state,
    refetch: () => { if (ticker) fetcher(ticker); },
  };
}
