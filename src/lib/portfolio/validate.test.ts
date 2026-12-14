import { describe, it, expect } from 'vitest';
import { parseDecisionInput, parseTradeInput } from './validate';

describe('parseDecisionInput', () => {
  it('accepts a minimal valid decision', () => {
    const r = parseDecisionInput({ ticker: '300750', market: 'A', action: 'buy' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ ticker: '300750', market: 'A', action: 'buy', source_type: 'manual' });
  });

  it('rejects unknown action and bad confidence', () => {
    expect(parseDecisionInput({ ticker: 'X', market: 'A', action: 'yolo' }).ok).toBe(false);
    expect(parseDecisionInput({ ticker: 'X', market: 'A', action: 'buy', confidence: 150 }).ok).toBe(false);
  });

  it('rejects inverted entry zone', () => {
    const r = parseDecisionInput({ ticker: 'X', market: 'A', action: 'buy', entry_low: 100, entry_high: 90 });
    expect(r.ok).toBe(false);
  });

  it('rejects whitespace-only ticker', () => {
    expect(parseDecisionInput({ ticker: '   ', market: 'A', action: 'buy' }).ok).toBe(false);
  });

  it('rejects ticker longer than 20 chars', () => {
    expect(parseDecisionInput({ ticker: 'A'.repeat(21), market: 'A', action: 'buy' }).ok).toBe(false);
  });

  it('rejects invalid expires_at date string', () => {
    expect(parseDecisionInput({ ticker: 'X', market: 'A', action: 'buy', expires_at: 'not-a-date' }).ok).toBe(false);
  });

  it('accepts valid ISO expires_at', () => {
    const r = parseDecisionInput({ ticker: 'X', market: 'A', action: 'buy', expires_at: '2026-12-31T00:00:00Z' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.expires_at).toBe('2026-12-31T00:00:00Z');
  });

  it('rejects oversized thesis (4001 chars)', () => {
    expect(parseDecisionInput({ ticker: 'X', market: 'A', action: 'buy', thesis: 'a'.repeat(4001) }).ok).toBe(false);
  });

  it('rejects oversized source_ref (>16KB)', () => {
    const r = parseDecisionInput({ ticker: 'X', market: 'A', action: 'buy', source_ref: { blob: 'x'.repeat(17000) } });
    expect(r.ok).toBe(false);
  });

  it('silently drops array source_ref', () => {
    const r = parseDecisionInput({ ticker: 'X', market: 'A', action: 'buy', source_ref: [1, 2, 3] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.source_ref).toBeUndefined();
  });
});

describe('parseTradeInput', () => {
  it('accepts a valid trade with defaults', () => {
    const r = parseTradeInput({ ticker: 'NVDA', direction: 'buy', price: 120.5, quantity: 10 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toMatchObject({ fee: 0, currency: 'USD' });
  });

  const trade = { direction: 'buy', price: 42, quantity: 8 };

  it.each([
    ['NVDA', 'USD'], ['BRK.B', 'USD'], ['nvda', 'USD'],
    ['00700.HK', 'HKD'], ['7.HK', 'HKD'],
    ['600519.SH', 'CNY'], ['000001.SZ', 'CNY'], ['430047.BJ', 'CNY'],
    ['9876.T', 'JPY'], ['987654.KS', 'KRW'], ['987653.KQ', 'KRW'],
    ['9876.TW', 'TWD'], ['9875.TWO', 'TWD'],
  ])('derives the currency for %s as %s', (ticker, currency) => {
    expect(parseTradeInput({ ...trade, ticker })).toMatchObject({
      ok: true, value: { ticker: ticker.toUpperCase(), currency },
    });
  });

  it.each(['600519', '700', '12345.XX', '600519.SS', '12345.SH', '123456.HK'])(
    'rejects %s when the listing venue is unclear', ticker => {
      const r = parseTradeInput({ ...trade, ticker });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toMatch(/market|currency|venue/i);
        expect(r.error).toMatch(/unknown|unclear|ambiguous|cannot|can't|unable|undetermined|unrecognized|could not/i);
      }
    },
  );

  it.each([['NVDA', 'USD'], ['00700.HK', 'HKD']])('accepts a matching currency for %s', (ticker, currency) => {
    expect(parseTradeInput({ ...trade, ticker, currency })).toMatchObject({ ok: true, value: { currency } });
  });

  it.each([['NVDA', 'CNY'], ['NVDA', 'usd'], ['00700.HK', 'USD']])(
    'rejects %s with mismatched currency %s', (ticker, currency) => {
      expect(parseTradeInput({ ...trade, ticker, currency })).toMatchObject({
        ok: false, error: expect.stringMatching(/mismatch|match|conflict|expected|must be/i),
      });
    },
  );

  it.each([['NVDA', 'USD'], ['00700.HK', 'HKD']])('infers currency for the TradeForm payload for %s', (ticker, currency) => {
    const r = parseTradeInput({ ticker, direction: 'buy', price: 42, quantity: 8, fee: 0, decision_id: undefined, executed_at: undefined });
    expect(r).toMatchObject({ ok: true, value: { currency } });
  });

  it('rejects non-positive price/quantity', () => {
    expect(parseTradeInput({ ticker: 'X', direction: 'buy', price: 0, quantity: 1 }).ok).toBe(false);
    expect(parseTradeInput({ ticker: 'X', direction: 'sell', price: 10, quantity: -5 }).ok).toBe(false);
  });

  it('rejects NaN price', () => {
    expect(parseTradeInput({ ticker: 'X', direction: 'buy', price: NaN, quantity: 1 }).ok).toBe(false);
  });

  it('rejects invalid direction (hold)', () => {
    expect(parseTradeInput({ ticker: 'X', direction: 'hold', price: 10, quantity: 1 }).ok).toBe(false);
  });

  it('rejects invalid executed_at date string', () => {
    expect(parseTradeInput({ ticker: 'X', direction: 'buy', price: 10, quantity: 1, executed_at: 'not-a-date' }).ok).toBe(false);
  });

  it('rejects oversized note and currency', () => {
    expect(parseTradeInput({ ticker: 'X', direction: 'buy', price: 10, quantity: 1, note: 'n'.repeat(4001) }).ok).toBe(false);
    expect(parseTradeInput({ ticker: 'X', direction: 'buy', price: 10, quantity: 1, currency: 'TOOLONGCUR' }).ok).toBe(false);
  });
});

describe('parseDecisionInput — recommendation_id', () => {
  const base = { ticker: '600519.SH', market: 'A', action: 'buy', source_type: 'manual' };
  it('is undefined when omitted', () => {
    const r = parseDecisionInput(base);
    expect(r.ok && r.value.recommendation_id).toBeUndefined();
  });
  it('accepts a uuid', () => {
    const r = parseDecisionInput({ ...base, recommendation_id: '11111111-1111-4111-8111-111111111111' });
    expect(r.ok && r.value.recommendation_id).toBe('11111111-1111-4111-8111-111111111111');
  });
  it('rejects a non-uuid and an empty string', () => {
    expect(parseDecisionInput({ ...base, recommendation_id: 'abc' })).toEqual({ ok: false, error: 'recommendation_id must be a uuid' });
    expect(parseDecisionInput({ ...base, recommendation_id: '' })).toEqual({ ok: false, error: 'recommendation_id must be a uuid' });
  });
  it('treats null as omitted', () => {
    const r = parseDecisionInput({ ...base, recommendation_id: null });
    expect(r.ok && r.value.recommendation_id).toBeUndefined();
  });
});
