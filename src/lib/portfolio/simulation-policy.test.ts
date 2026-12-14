import { describe, expect, it } from 'vitest';
import { computePositions, type TradeLike } from './positions';

// Synthetic arithmetic vectors for portfolio-simulation-policy/1.0 only.
// Prices and quantities carry 8 decimals each, amounts carry 16.
const unit = 100_000_000n;
const money = unit * unit;
const full = 10_000n;
type Line = {
  id: string;
  held: bigint;
  price: bigint | 'halted' | null;
  order?: { kind: 'target' | 'delta'; bps: bigint };
};

// One row per listing, including unchanged holdings. Validate exact proposed
// values before truncation, then settle every leg from the same snapshot.
function batch(cash: bigint, lines: Line[]) {
  if (new Set(lines.map(l => l.id)).size !== lines.length) throw Error('duplicate');
  const priced = lines.map(({ price, ...line }) => {
    if (price === 'halted') throw Error('halted');
    if (price === null || price <= 0n) throw Error('missing_price');
    return { ...line, price };
  });
  const nav = priced.reduce((n, l) => n + l.price * l.held, cash);
  if (cash < 0n || nav <= 0n) throw Error('capital');
  let available = nav * full;
  const legs = priced.map(({ id, price, held, order }) => {
    const base = order?.kind === 'target' ? 0n : held;
    const change = nav * (order?.bps ?? 0n);
    const intended = base * price * full + change;
    if (intended < 0n) throw Error('oversell');
    available -= intended;
    const quantity = base + change / (price * full);
    return { id, quantity, delta: quantity - held, price };
  });
  if (available < 0n) throw Error('over_limit');
  const fills = legs.filter(l => l.delta !== 0n).sort((a, b) =>
    Number(a.delta > 0n) - Number(b.delta > 0n) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const { delta, price } of fills) {
    cash -= delta * price;
    if (cash < 0n) throw Error('insufficient_cash');
  }
  const marked = legs.reduce((n, l) => n + l.quantity * l.price, cash);
  if (marked !== nav) throw Error('unbalanced');
  return { cash, nav, fills };
}

describe('portfolio-simulation-policy/1.0', () => {
  it('keeps manual fees in weighted cost and realized P&L exactly once', () => {
    const buy: TradeLike = { ticker: 'SYN', currency: 'USD', executed_at: '2030-01-01T00:00:00Z',
      direction: 'buy', quantity: 10, price: 100, fee: 10 };
    const [p] = computePositions([buy, { ...buy, executed_at: '2030-01-02T00:00:00Z',
      direction: 'sell', quantity: 4, price: 110, fee: 4 }]);
    expect(p).toMatchObject({ shares: 6, avgCost: 101, realizedPnl: 32 });
    expect(p.realizedPnl + (108 - p.avgCost) * p.shares).toBe(74);
  });

  it('distinguishes a 10% target from +10 percentage points after appreciation', () => {
    const opened = batch(100n * money, [{ id: 'A', held: 0n, price: 10n * unit,
      order: { kind: 'target', bps: 2000n } }]);
    expect(opened.cash).toBe(80n * money);
    expect(opened.fills[0].quantity).toBe(2n * unit);
    const line = { id: 'A', held: opened.fills[0].quantity, price: 12n * unit };
    const target = batch(opened.cash, [{ ...line, order: { kind: 'target', bps: 1000n } }]);
    const delta = batch(opened.cash, [{ ...line, order: { kind: 'delta', bps: 1000n } }]);
    expect(target).toMatchObject({ nav: 104n * money, cash: 9_360_000_008n * unit,
      fills: [{ quantity: 86_666_666n, delta: -113_333_334n }] });
    expect(delta).toMatchObject({ nav: 104n * money, cash: 6_960_000_008n * unit,
      fills: [{ quantity: 286_666_666n, delta: 86_666_666n }] });
  });

  const switchOrders: Line[] = [
    { id: 'Z', held: 10n * unit, price: 10n * unit, order: { kind: 'target', bps: 4000n } },
    { id: 'B', held: 0n, price: 5n * unit, order: { kind: 'delta', bps: 3000n } },
    { id: 'A', held: 0n, price: 3n * unit, order: { kind: 'target', bps: 3000n } },
  ];

  it('sells before buys and ignores input order', () => {
    const result = batch(0n, switchOrders);
    expect(result).toEqual(batch(0n, [...switchOrders].reverse()));
    expect(result).toMatchObject({ cash: 0n, nav: 100n * money, fills: [
      { id: 'Z', delta: -6n * unit }, { id: 'A', delta: 10n * unit }, { id: 'B', delta: 6n * unit },
    ] });
  });

  it('rejects the entire batch on an unresolved mark, duplicate or limit breach', () => {
    const [z, b, a] = switchOrders;
    expect(() => batch(0n, [z, b, { ...a, price: 'halted' }])).toThrow('halted');
    expect(() => batch(0n, [{ ...z, order: undefined, price: null }, a])).toThrow('missing_price');
    expect(() => batch(0n, [z, a, a])).toThrow('duplicate');
    expect(() => batch(0n, [{ ...z, order: undefined }, a])).toThrow('over_limit');
    expect(() => batch(0n, [z, { ...a, order: { kind: 'delta', bps: -1n } }])).toThrow('oversell');
  });

  it('does not fund a buy with the fractional residue of a truncated sale', () => {
    const sell: Line = { id: 'Z', held: unit, price: 3n * unit, order: { kind: 'delta', bps: -1000n } };
    const buy: Line = { id: 'A', held: unit, price: unit, order: { kind: 'delta', bps: 1000n } };
    expect(batch(0n, [sell, { ...buy, order: undefined }]).cash).toBe(39_999_999n * unit);
    expect(() => batch(0n, [sell, buy])).toThrow('insufficient_cash');
  });
});
