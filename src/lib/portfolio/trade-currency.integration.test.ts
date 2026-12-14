// Manual trades and subsequent Feishu fills share one position per owner and ticker.
import { beforeAll, beforeEach, afterEach, afterAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { parseTradeInput } from './validate';

const enabled = !!process.env.S4_TEST_STATE;

describe.skipIf(!enabled)('manual trade currency and Feishu ingestion isolated PostgreSQL', () => {
  let pool: Pool; let db: PoolClient;

  beforeAll(() => {
    const state = JSON.parse(readFileSync(process.env.S4_TEST_STATE!, 'utf8'));
    pool = new Pool({ connectionString: state.adminUrl });
  });
  afterAll(async () => { await pool.end(); });
  beforeEach(async () => { db = await pool.connect(); await db.query('begin'); });
  afterEach(async () => { await db.query('rollback'); db.release(); });

  it.each([
    ['NVDA', 'US', 'USD'],
    ['00700.HK', 'HK', 'HKD'],
    ['600519.SH', 'A', 'CNY'],
  ])('combines manual and imported trades for %s (%s) in %s', async (ticker, market, currency) => {
    const owner = randomUUID();
    const analyst = randomUUID();
    await db.query('insert into auth.users(id,email) values($1,$2)', [owner, `${owner}@example.test`]);
    await db.query("insert into public.analyst_profiles(id,user_id,display_name) values($1,$2,'Test analyst')", [analyst, owner]);

    const parsed = parseTradeInput({ ticker, direction: 'buy', price: 42, quantity: 8 });
    if (!parsed.ok) expect.fail(parsed.error);
    const trade = parsed.value;
    await db.query(`insert into public.trades(user_id,ticker,direction,price,quantity,fee,currency,executed_at)
      values($1,$2,$3,$4,$5,$6,$7,'2026-06-01T01:00:00Z')`,
    [owner, trade.ticker, trade.direction, trade.price, trade.quantity, trade.fee, trade.currency]);

    const sourceId = randomUUID();
    const payload = {
      sourceId, analystKey: 'test-analyst', approvedAt: '2026-06-02T01:05:00Z',
      recommendation: {
        ticker, market, action: 'add', reference_price: 43, confidence: 65, rationale: 'Test addition',
        target_price: 50, stop_loss: 39, horizon: 'short', thesis_ref: 'test-thesis', recommended_at: '2026-06-02T01:00:00Z',
      },
      execution: { price: 43, quantity: 5, fee: 1, executed_at: '2026-06-02T01:10:00Z', note: 'Test fill' },
    };
    const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');

    // Preserve the original database error if the manual currency causes a conflict.
    await db.query('savepoint ingest');
    try {
      const result = await db.query('select public.ingest_feishu_simulation($1,$2,$3,$4,$5) as receipt',
        [owner, analyst, sourceId, hash, payload]);
      expect(result.rows[0].receipt).toMatchObject({ replayed: false, tradeId: expect.any(String) });
      await db.query('release savepoint ingest');
    } catch (error) {
      await db.query('rollback to savepoint ingest');
      throw error;
    }

    const trades = await db.query('select currency from public.trades where user_id = $1 and ticker = $2', [owner, ticker]);
    expect(trades.rows).toEqual([{ currency }, { currency }]);
    const positions = await db.query('select currency, shares::float8 as shares from public.positions where user_id = $1 and ticker = $2', [owner, ticker]);
    expect(positions.rows).toEqual([{ currency, shares: 13 }]);
  });
});
