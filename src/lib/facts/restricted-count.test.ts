import {expect, it, vi} from 'vitest';
import {restrictedCount} from './restricted-count';

vi.mock('server-only', () => ({}));
const db = vi.hoisted(() => ({
  filingsOfIssuer: vi.fn(async () => [{filing_id:'g', mapping_gen:1, source:'tushare'}]),
  factsByIds: vi.fn(async () => [['ok','3M'],['staged','3M'],['ok','NONSTANDARD']].map(([status,duration]) => ({status, duration, issuer_id:'i', market:'CN', filing_id:'g'}))),
  readFactsLineage: vi.fn(async () => ({rows:[{filing_id:'g',duration:'3M'},{filing_id:'g',duration:'6M'}], stateRevs:[], conflicts:[], truncated:false})),
  metricsOfIssuer: vi.fn(async () => [{metric:'a',inputs:[{filing_id:'g'}],based_on_lineage:[]}]),
  stateRevs: vi.fn(async () => []),
  lineageOf: vi.fn(async () => ['i']),
}));
vi.mock('../supabase/admin', () => ({getAdminSupabase: () => ({})}));
vi.mock('./db', async original => ({...await original<typeof import('./db')>(), supabaseFactsDb: () => db}));
vi.mock('./derive', async original => ({...await original<typeof import('./derive')>(),
  deriveLineageMetrics: () => [{metric:'a', inputs:[{filing_id:'g'}]}]}));

it('counts only matching published facts and metrics, including historical derivations', async () => {
  const common = {lineage:['i'],market:'CN' as const,target:'i',today:'2026-01-01',limit:2};
  const facts = {...common,kind:'facts',history:true,asOf:common.today} as const;
  expect(await restrictedCount('anon',{...facts,factIds:['x','y','z']})).toBe(1);
  expect(await restrictedCount('signed_in',{...facts,concepts:['x'],durations:new Set(['3M'])})).toBe(1);
  for (const asOf of [undefined,common.today]) {
    const query = {...common,kind:'metrics',asOf} as const;
    expect(await restrictedCount('anon',query)).toBe(1);
    expect(await restrictedCount('anon',{...query,metrics:['b']})).toBe(0);
  }
});
