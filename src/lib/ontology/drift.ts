import { callRpc, type TableClient } from '../db/table-client';
import { recordAttempt } from '../dq/freshness';

const dataset = 'entity_master.drift';
type Drift = { total: number; byCategory: Record<string, number> };
type Group = { category: string; count: number; keys: string[] };

export async function recordEntityMasterDrift(deps: { tables: TableClient; now?: () => Date }): Promise<Drift | null> {
  try {
    // Aggregate before PostgREST applies its result row cap.
    const groups = await callRpc(deps.tables, 'entity_master_drift_summary', {}) as Group[];
    const byCategory: Record<string, number> = {};
    const keys: Record<string, string[]> = {};
    let total = 0;
    for (const group of groups) {
      total += group.count;
      byCategory[group.category] = group.count;
      keys[group.category] = group.keys;
    }
    const now = deps.now?.() ?? new Date();
    const status = await recordAttempt(deps.tables, dataset, {
      ok: total === 0, cadence: 'daily', now, detail: { total, byCategory, keys },
    });
    // The shared cadence grace period can mask a first discrepancy after success.
    if (total > 0 && status === 'fresh') {
      await deps.tables.update('dq_freshness', { dataset, last_attempt_at: now.toISOString() }, { status: 'error' });
    }
    return { total, byCategory };
  } catch (error) {
    console.error('Entity master drift check failed', error);
    return null;
  }
}
