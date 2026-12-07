/** Tencent minute price-tape fallback for Hong Kong and US shares. */

import { KlineProviderError, type SourceKlineBar, type SourceKlineSeries } from '@/lib/data/kline/types';
import { resolveTencentUsSymbol, tencentKlineRequest, tencentKlineTarget } from './tencent';

type MinuteRange = '1d' | '5d';

function objectValue(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

const CLOCK = /^([01]\d|2[0-3])([0-5]\d)$/;
const DECIMAL = /^\d+(?:\.\d+)?$/;

export function parseTencentMinuteTape(payload: unknown, symbol: string, range: MinuteRange): SourceKlineBar[] {
  const root = objectValue(payload);
  if (!root || root.code !== 0) {
    throw new KlineProviderError('protocol', 'Tencent minute tape response reported an error');
  }
  const tape = objectValue(objectValue(root.data)?.[symbol])?.data;
  if (range === '5d' ? !Array.isArray(tape) : !objectValue(tape)) {
    throw new KlineProviderError('protocol', 'Tencent minute tape response is missing sessions');
  }

  const hk = symbol.startsWith('hk');
  const bars: SourceKlineBar[] = [];
  for (const session of Array.isArray(tape) ? tape : [tape]) {
    const day = objectValue(session);
    if (!day || typeof day.date !== 'string' || !/^\d{8}$/.test(day.date) || !Array.isArray(day.data)) {
      throw new KlineProviderError('protocol', 'Tencent minute tape session schema changed');
    }
    const date = day.date.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    let previousClock = '';
    let previousPrice: number | undefined;
    let previousVolume = 0;
    for (const point of day.data) {
      const fields = typeof point === 'string' ? point.trim().split(/\s+/) : [];
      const [clock, price, cumulative, amount] = fields;
      const time = CLOCK.exec(clock ?? '');
      const close = Number(price);
      const cumulativeVolume = Number(cumulative);
      if (fields.length !== (hk ? 4 : 3) || !time || clock <= previousClock
        || !DECIMAL.test(price) || !Number.isFinite(close) || close <= 0
        || !/^\d+$/.test(cumulative) || !Number.isSafeInteger(cumulativeVolume)
        || (hk && (!DECIMAL.test(amount) || !Number.isFinite(Number(amount))))) {
        throw new KlineProviderError('protocol', 'Tencent minute tape point schema changed');
      }
      const volume = cumulativeVolume - previousVolume;
      if (volume < 0) {
        throw new KlineProviderError('protocol', 'Tencent minute tape cumulative volume decreased');
      }
      const open = previousPrice ?? close;
      // Preserve the exchange-local wall clock, as with Eastmoney minute bars.
      bars.push({ time: `${date} ${time[1]}:${time[2]}`, open, high: Math.max(open, close), low: Math.min(open, close), close, volume });
      previousClock = clock;
      previousPrice = close;
      previousVolume = cumulativeVolume;
    }
  }
  if (!bars.length) throw new KlineProviderError('empty', 'Tencent minute tape has no points');
  return bars.sort((a, b) => a.time.localeCompare(b.time));
}

export async function fetchTencentMinuteKline(
  ticker: string,
  market: 'HK' | 'US',
  range: MinuteRange,
  options: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<SourceKlineSeries | null> {
  if (market === 'US' && range === '5d') return null;
  const deadline = AbortSignal.timeout(options.timeoutMs ?? 4_500);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  try {
    const symbol = market === 'US'
      ? await resolveTencentUsSymbol(ticker, signal)
      : tencentKlineTarget(ticker, 'none')?.symbol;
    if (!symbol) return null;
    const endpoint = market === 'US' ? 'UsMinute/query' : range === '5d' ? 'day/query' : 'minute/query';
    const url = `https://web.ifzq.gtimg.cn/appstock/app/${endpoint}?code=${symbol}`;
    const response = await tencentKlineRequest(url, signal);
    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      if (signal.aborted) throw error;
      throw new KlineProviderError('protocol', 'Tencent minute tape response is invalid JSON');
    }
    return { source: 'tencent', bars: parseTencentMinuteTape(payload, symbol, range), adjustment: 'intraday', volumeUnit: 'shares' };
  } catch (error) {
    if (error instanceof KlineProviderError) throw error;
    throw new KlineProviderError('transient', signal.aborted ? 'Tencent minute tape request aborted' : 'Tencent minute tape request failed', true);
  }
}
