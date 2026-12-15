import { describe, expect, it, vi } from 'vitest';
import type { TableClient } from '../../db/table-client';
import { applyDualCounters, planDualCounters } from './dual-counter';

const pair = { hkdCode:'07811', rmbCode:'87811', row:2, name:'FIXTURE', category:'Equity', isin:null };
const input = { sha256:'fixture', otherCurrencyRefs:[], pairs:[pair], issues:[] };
const side = (id: string) => ({ listing:id, instrument:'i'+id, issuer:null, currency:'HKD' });
const candidate = { pair, hkd:side('a'), rmb:side('b'), identifiers:0, memberships:0 };
const fail = () => { throw new Error('unexpected database operation'); };
const client: TableClient = { select:fail, count:fail, update:fail, insert:fail, upsert:fail, rpc:fail };

describe('dual counter plan', () => {
  it('reports every pair beyond the sample cap and does no dry-run IO', async () => {
    const entries = Array.from({ length:23 }, (_, i) => ({ ...candidate, pair:{ ...pair, row:i+2 } }));
    const report = await applyDualCounters(client, planDualCounters({ ...input, entries }), { limit:21 });
    expect(report).toMatchObject({ writes:0, counts:{ would_merge:21, deferred:2, trading_currency_mismatch:23 } });
    expect(report.samples.would_merge).toHaveLength(20);
    expect(report.pairs).toHaveLength(23);
    expect(report.trading_currency_mismatch).toHaveLength(23);
  });
  it('preserves issues, missing tickers and excluded pairs', async () => {
    const issues = [{ code:'X', reason:'invalid_rmb_code', row:10 }];
    const entries = [{ ...candidate, rmb:null }, { ...candidate, pair:{ ...pair, category:'Debt' } }];
    const report = await applyDualCounters(client, planDualCounters({ ...input, issues, entries }), { apply:true });
    expect(report).toMatchObject({ issues, pairs:[
      { outcome:'one_side_missing', missing:['87811.HK'] }, { outcome:'out_of_scope', hkdCode:'07811' },
    ] });
  });
  it('counts cleanup separately from a merge that retains the former instrument', async () => {
    const rpc = vi.fn().mockResolvedValueOnce('merged').mockResolvedValueOnce('retained_former');
    const plan = planDualCounters({ ...input, entries:[candidate,candidate] });
    expect(await applyDualCounters({ ...client, rpc }, plan, { apply:true }))
      .toMatchObject({ writes:3, counts:{ merged:2 }, pairs:[{ reason:'merged' }, { reason:'retained_former' }] });
  });
  it('passes both observed instruments and listings to the guarded write and reports a lost race', async () => {
    const rpc = vi.fn(async () => 'stale_listing');
    const plan = planDualCounters({ ...input, entries:[candidate] });
    const report = await applyDualCounters({ ...client, rpc }, plan, { apply:true });
    expect(rpc).toHaveBeenCalledWith('merge_dual_counter', expect.objectContaining({
      p_hkd_listing:'a', p_rmb_listing:'b', p_hkd_instrument:'ia', p_former:'ib',
    }));
    expect(report).toMatchObject({ writes:0, pairs:[{ outcome:'needs_review', reason:'stale_listing' }] });
  });
});

it('reports other currency references separately and emits apply progress every 200 candidates', async () => {
  const otherCurrencyRefs = [{ code:'97811', currency:'USD', rmbCode:'87811', row:3 }];
  const entries = Array.from({ length:401 }, () => ({ ...candidate, rmb:null }));
  const plan = planDualCounters({ ...input, otherCurrencyRefs, entries });
  const onProgress = vi.fn();
  const dry = await applyDualCounters(client, plan, { onProgress });
  expect(dry.counts).toMatchObject({ other_currency_refs:1, issues:0 });
  expect(onProgress).not.toHaveBeenCalled();
  await applyDualCounters(client, plan, { apply:true, onProgress });
  expect(onProgress.mock.calls).toEqual([[200], [400]]);
});

it('requires the HKD link before merging an issuer-bearing RMB counter', async () => {
  const entries = [{ ...candidate, rmb:{ ...candidate.rmb, issuer:'owner' } }];
  expect(await applyDualCounters(client, planDualCounters({ ...input, entries }), { apply:true }))
    .toMatchObject({ writes:0, pairs:[{ outcome:'needs_review', reason:'second_counter_issuer_only' }] });
});

it('reports a replay with no cleanup as already merged without writes', async () => {
  const plan = planDualCounters({ ...input, entries:[candidate] });
  expect(await applyDualCounters({ ...client, rpc:async () => 'replay_noop' }, plan, { apply:true }))
    .toMatchObject({ writes:0, pairs:[{ outcome:'already_merged', reason:'replay_noop' }] });
});
