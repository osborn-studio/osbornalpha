import { describe, expect, it, vi } from 'vitest';
import { memoryTableClient } from '../db/memory-table-client';
import { recordEntityMasterDrift } from './drift';

describe('recordEntityMasterDrift', () => {
  it('records a clean run, immediate drift with bounded samples, then recovery', async () => {
    const tables = memoryTableClient({ dq_freshness: ['dataset'] });
    const keys = Array.from({ length: 20 }, (_, i) => String(i));
    const rpc = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([
      { category: 'unknown_exchange', count: 1200, keys },
      { category: 'listing_mismatch', count: 1, keys: ['ZX'] },
    ]).mockResolvedValueOnce([]);
    const deps = { tables: { ...tables, rpc } };
    expect(await recordEntityMasterDrift(deps)).toEqual({ total: 0, byCategory: {} });
    const lastOk = tables.rows('dq_freshness')[0].last_ok_at;
    const summary = { total: 1201, byCategory: { unknown_exchange: 1200, listing_mismatch: 1 } };
    expect(await recordEntityMasterDrift(deps)).toEqual(summary);
    expect(tables.rows('dq_freshness')).toEqual([expect.objectContaining({
      dataset: 'entity_master.drift', expected_cadence: 'daily', last_ok_at: lastOk, status: 'error',
      detail: { ...summary, keys: { unknown_exchange: keys, listing_mismatch: ['ZX'] } },
    })]);
    await recordEntityMasterDrift(deps);
    expect(tables.rows('dq_freshness')[0]).toMatchObject({ status: 'fresh', consecutive_errors: 0 });
  });

  it('logs RPC failures without reporting a clean check', async () => {
    const tables = memoryTableClient({ dq_freshness: ['dataset'] });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const rpc = vi.fn().mockRejectedValue(new Error('offline'));
      await expect(recordEntityMasterDrift({ tables: { ...tables, rpc } })).resolves.toBeNull();
      expect(log).toHaveBeenCalled();
      expect(tables.rows('dq_freshness')).toEqual([]);
    } finally { log.mockRestore(); }
  });
});
