import { describe, expect, it } from 'vitest';
import { parseTencentMinuteTape } from './tencent-minute';

const tape = (symbol: string, data: unknown) => ({ code: 0, data: { [symbol]: { data } } });

describe('parseTencentMinuteTape', () => {
  it('builds HK bars at exchange-local times with price-derived OHLC and incremental shares', () => {
    const payload = tape('hk00700', {
      date: '20261207',
      data: ['0930 336.000 100 33600.000', '0931 335.800 150 50390.000', '0932 337.000 150 50390.000'],
    });
    expect(parseTencentMinuteTape(payload, 'hk00700', '1d')).toEqual([
      { time: '2026-12-07 09:30', open: 336, high: 336, low: 336, close: 336, volume: 100 },
      { time: '2026-12-07 09:31', open: 336, high: 336, low: 335.8, close: 335.8, volume: 50 },
      { time: '2026-12-07 09:32', open: 335.8, high: 337, low: 335.8, close: 337, volume: 0 },
    ]);
  });

  it('orders HK five-day sessions oldest first and resets open and volume each day', () => {
    const payload = tape('hk00700', [
      { date: '20261207', data: ['0930 336.000 50 16800.000'], prec: '334.400' },
      { date: '20261204', data: ['0930 339.000 100 33900.000'], prec: '341.800' },
    ]);
    expect(parseTencentMinuteTape(payload, 'hk00700', '5d')).toEqual([
      { time: '2026-12-04 09:30', open: 339, high: 339, low: 339, close: 339, volume: 100 },
      { time: '2026-12-07 09:30', open: 336, high: 336, low: 336, close: 336, volume: 50 },
    ]);
  });

  it('parses the three-field US tape without shifting New York wall-clock time', () => {
    const payload = tape('usAAPL.OQ', {
      date: '20261204',
      data: ['0930 348.37 872157', '0931 348.38 872200'],
    });
    expect(parseTencentMinuteTape(payload, 'usAAPL.OQ', '1d')).toEqual([
      { time: '2026-12-04 09:30', open: 348.37, high: 348.37, low: 348.37, close: 348.37, volume: 872157 },
      { time: '2026-12-04 09:31', open: 348.37, high: 348.38, low: 348.37, close: 348.38, volume: 43 },
    ]);
  });

  it.each(['0960 336 150 50390.000', '0931 nope 150 50390.000', '0931 336 150', '0931 336 99 50390.000'])(
    'rejects a malformed or volume-regressing HK point (%s) after a valid point',
    (point) => {
      const payload = tape('hk00700', { date: '20261207', data: ['0930 336 100 33600.000', point] });
      expect(() => parseTencentMinuteTape(payload, 'hk00700', '1d')).toThrow(expect.objectContaining({ kind: 'protocol' }));
    },
  );

  it.each([
    ['1d', { date: '20261207', data: [] }],
    ['5d', []],
  ] as const)('classifies an empty %s tape as empty', (range, data) => {
    expect(() => parseTencentMinuteTape(tape('hk00700', data), 'hk00700', range))
      .toThrow(expect.objectContaining({ kind: 'empty' }));
  });

  it('classifies a non-zero provider code as a protocol error', () => {
    expect(() => parseTencentMinuteTape({ code: 1, msg: 'param error' }, 'hk00700', '1d'))
      .toThrow(expect.objectContaining({ kind: 'protocol' }));
  });
});
