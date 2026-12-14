import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTraceWriter, writeCitations, writeProvenanceSummary, type CitationRow } from './trace';

const ids = { runId: 'r', userId: 'u' };
const columns = { run_id: 'r', user_id: 'u' };
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

function storage() {
  const insert = vi.fn().mockResolvedValue({ error: null });
  const eq = vi.fn().mockResolvedValue({ error: null });
  const update = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ insert, update }));
  return { from, insert, update, eq };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('run trace', () => {
  it('queues snapshots in sequence, redacts nested values before hashing and drains once', async () => {
    const db = storage();
    const writer = createTraceWriter(db, ids);
    const data = { a: ['sk-123456789012', { b: 'api_key=hidden' }] };
    writer.step('system_prompt', null, data);
    data.a.length = 0;
    writer.step('model_turn', null, {});
    expect(db.from).not.toHaveBeenCalled();
    expect(await writer.flush()).toEqual({ written: 2, failed: 0 });
    expect(db.from).toHaveBeenCalledWith('ai_run_steps');
    const payload = { a: ['[redacted]', { b: 'api_key=[redacted]' }] };
    expect(db.insert).toHaveBeenCalledWith([
      { ...columns, seq: 0, kind: 'system_prompt', name: null, payload, payload_sha256: hash(JSON.stringify(payload)) },
      expect.objectContaining({ seq: 1 }),
    ]);
    expect(await writer.flush()).toEqual({ written: 0, failed: 0 });
    expect(db.insert).toHaveBeenCalledOnce();
  });

  it('cuts UTF-8 on a character boundary and hashes the entire JSON text', async () => {
    const db = storage();
    const writer = createTraceWriter(db, ids);
    const result = { text: '界🙂'.repeat(11000) };
    writer.step('tool_result', 'quote', result);
    await writer.flush();
    const [row] = db.insert.mock.calls[0][0];
    expect(row.payload.truncated).toBe(true);
    expect(Buffer.byteLength(row.payload.head)).toBeGreaterThan(65000);
    expect(Buffer.byteLength(row.payload.head)).toBeLessThanOrEqual(65536);
    expect(JSON.stringify(result).startsWith(row.payload.head)).toBe(true);
    expect(row.payload.head).not.toMatch(/[\uD800-\uDBFF]$/);
    expect(row.payload_sha256).toBe(hash(JSON.stringify(result)));
  });

  it('counts failed chunks and continues without logging details', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = storage();
    db.insert.mockResolvedValueOnce({ error: { message: 'private' } });
    const writer = createTraceWriter(db, ids);
    for (let i = 0; i < 201; i++) writer.step('tool_call', 'quote', { i });
    expect(await writer.flush()).toEqual({ written: 1, failed: 200 });
    expect(db.insert.mock.calls[1][0][0].seq).toBe(200);
    expect(warn.mock.calls).toEqual([['ai run trace write failed', { run_id: 'r', code: 'storage_unavailable' }]]);
  });

  it('contains serialization and storage exceptions', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = { from() { throw new Error('offline'); } };
    const writer = createTraceWriter(db, ids);
    writer.step('tool_result', null, BigInt(1));
    writer.step('model_turn', null, {});
    expect(await writer.flush()).toEqual({ written: 0, failed: 2 });
    expect(await writeCitations(db, ids, [citation])).toEqual({ written: 0, failed: true });
    expect(await writeProvenanceSummary(db, 'r', summary, 'v1')).toEqual({ ok: false });
  });

  const citation: CitationRow = {
    ordinal: 0, char_start: 2, char_end: 4, number_text: '42', class: 'sourced', check_result: 'ok',
    handle: 'a', ref: { id: 1 }, ref_hash: 'hash', grade: 'value', source_value_text: '42',
    source_unit: 'USD', expr: 'a', inputs: ['a'], live_source: 'quote', live_fetched_at: '2026-01-01T00:00:00Z',
  };
  const summary = { total: 1, sourced: 1, live: 0, derived: 0, unsourced: 0, mismatch: 0 };

  it('persists all citation fields and scopes the summary to the run', async () => {
    const db = storage();
    expect(await writeCitations(db, ids, [citation])).toEqual({ written: 1, failed: false });
    expect(db.from).toHaveBeenCalledWith('ai_run_citations');
    expect(db.insert).toHaveBeenCalledWith([{ ...citation, ...columns }]);
    expect(await writeProvenanceSummary(db, 'r', summary, 'v1')).toEqual({ ok: true });
    expect(db.from).toHaveBeenCalledWith('ai_runs');
    expect(db.update).toHaveBeenCalledWith({ provenance_summary: summary, citation_contract: 'v1' });
    expect(db.eq).toHaveBeenCalledWith('id', 'r');
  });
});
