import { describe, expect, it, vi } from 'vitest';
import {
  completeAiRun,
  createAiRun,
  failAiRun,
  failStaleAiRuns,
  aiEventMetadata,
  stableAiErrorCode,
} from './runs';

function makeRunDb() {
  const single = vi.fn().mockResolvedValue({ data: { id: 'run-1' }, error: null });
  const select = vi.fn(() => ({ single }));
  const insert = vi.fn((_row: Record<string, unknown>) => ({ select }));
  const eq = vi.fn().mockResolvedValue({ error: null });
  const update = vi.fn((_row: Record<string, unknown>) => ({ eq }));
  return {
    client: { from: vi.fn(() => ({ insert, update })) } as any,
    insert,
    update,
    eq,
  };
}

describe('ai run lifecycle', () => {
  it('creates a running row with a capped and redacted question', async () => {
    const db = makeRunDb();
    const question = `api_key=should-not-survive ${'x'.repeat(3000)}`;

    const id = await createAiRun(db.client, {
      userId: 'user-1',
      ticker: 'AAPL',
      methodId: 'john-cameron-5step',
      question,
    });

    expect(id).toBe('run-1');
    const inserted = db.insert.mock.calls[0][0] as Record<string, any>;
    expect(inserted).toMatchObject({
      user_id: 'user-1',
      ticker: 'AAPL',
      method_id: 'john-cameron-5step',
      status: 'running',
    });
    expect(inserted.question).not.toContain('should-not-survive');
    expect(inserted.question.length).toBeLessThanOrEqual(2000);
  });

  it('completes with sanitized visible text and bounded duration', async () => {
    const db = makeRunDb();

    await completeAiRun(db.client, 'run-1', {
      contentMd: '工具 search — {"source":"raw"}\n可见结论',
      verdict: { rating: 'hold', api_key: 'hidden' },
      durationMs: 1200.4,
    });

    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'completed',
      content_md: '可见结论',
      verdict: { rating: 'hold' },
      duration_ms: 1200,
      error_code: null,
    }));
    expect(db.eq).toHaveBeenCalledWith('id', 'run-1');
  });

  it('records stable failure codes and safe partial content', async () => {
    const db = makeRunDb();

    await failAiRun(db.client, 'run-1', {
      errorCode: 'provider_timeout',
      partialContent: '部分结果',
      durationMs: 500,
    });

    expect(db.update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'failed',
      error_code: 'provider_timeout',
      content_md: '部分结果',
      duration_ms: 500,
    }));
  });

  it('reconciles interrupted running rows before a new run starts', async () => {
    const update = vi.fn();
    const eqStatus = vi.fn();
    const eqUser = vi.fn();
    const lt = vi.fn().mockResolvedValue({ error: null, count: 2 });
    update.mockReturnValue({ eq: eqStatus });
    eqStatus.mockReturnValue({ eq: eqUser });
    eqUser.mockReturnValue({ lt });
    const db = { from: vi.fn(() => ({ update })) } as any;

    const count = await failStaleAiRuns(db, 'user-1', new Date('2026-07-19T00:00:00Z'));

    expect(count).toBe(2);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      status: 'failed',
      error_code: 'run_interrupted',
    }), { count: 'exact' });
    expect(eqStatus).toHaveBeenCalledWith('status', 'running');
    expect(eqUser).toHaveBeenCalledWith('user_id', 'user-1');
    expect(lt).toHaveBeenCalledWith('created_at', '2026-07-19T00:00:00.000Z');
  });

  it('maps provider failures without storing raw messages', () => {
    expect(stableAiErrorCode(new Error('connect timeout to upstream'))).toBe('provider_timeout');
    expect(stableAiErrorCode(new Error('quota exhausted'))).toBe('quota_exhausted');
    expect(stableAiErrorCode(new Error('llm 401: invalid api key'))).toBe('provider_auth');
    expect(stableAiErrorCode(new Error('llm 404: model not found'))).toBe('provider_model_invalid');
    expect(stableAiErrorCode(new Error('llm 429: rate limit exceeded'))).toBe('provider_rate_limited');
    expect(stableAiErrorCode(new DOMException('This operation was aborted', 'AbortError'))).toBe('provider_timeout');
    expect(stableAiErrorCode(new Error('socket stream aborted'))).toBe('stream_error');
    expect(stableAiErrorCode(new Error('model hop budget exhausted before final response'))).toBe('hop_budget_exhausted');
    expect(stableAiErrorCode(new Error('sensitive provider detail'))).toBe('provider_error');
  });

  it('uses one stable metadata shape for client lifecycle events', () => {
    expect(aiEventMetadata({
      runId: 'run-1',
      ticker: 'AAPL',
      methodId: 'john-cameron-5step',
      durationMs: 1250.6,
    })).toEqual({
      run_id: 'run-1',
      ticker: 'AAPL',
      method_id: 'john-cameron-5step',
      duration_ms: 1251,
    });
  });

  it('includes a stable error code in failed client lifecycle events', () => {
    expect(aiEventMetadata({
      runId: 'run-1',
      ticker: 'AAPL',
      methodId: 'john-cameron-5step',
      errorCode: 'stream_incomplete',
    })).toMatchObject({ error_code: 'stream_incomplete' });
  });
});

describe('run provenance', () => {
  it('omits default origin columns and requires a named eval set for evaluations', async () => {
    const db = makeRunDb();
    const base = { userId: 'u', methodId: 'm' };
    await createAiRun(db.client, base);
    expect(db.insert.mock.calls[0][0]).not.toHaveProperty('origin');
    expect(db.insert.mock.calls[0][0]).not.toHaveProperty('eval_set');
    await createAiRun(db.client, { ...base, origin: 'eval', evalSet: 'x' });
    expect(db.insert.mock.calls[1][0]).toMatchObject({ origin: 'eval', eval_set: 'x' });
    await expect(createAiRun(db.client, { ...base, origin: 'eval' })).rejects.toThrow(/evalSet/);
    expect(db.insert).toHaveBeenCalledTimes(2);
  });

  const fields = { provider: 'p', model: 'm', keySource: 'byo' as const };
  it.each(['complete', 'fail'])('tries provider columns then retries the original %s update once', async (status) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const db = makeRunDb();
    db.eq.mockResolvedValueOnce({ error: { message: 'missing column' } });
    const base = { ...fields, durationMs: 1 };
    try {
      if (status === 'complete') await completeAiRun(db.client, 'r', { ...base, contentMd: 'ok', verdict: null });
      else await failAiRun(db.client, 'r', { ...base, partialContent: '', errorCode: 'timeout' });
      expect(db.update).toHaveBeenCalledTimes(2);
      const [[first], [retry]] = db.update.mock.calls;
      expect(first).toEqual({ ...retry, provider: 'p', model: 'm', key_source: 'byo' });
      for (const key of ['provider', 'model', 'key_source']) expect(retry).not.toHaveProperty(key);
      expect(warn).toHaveBeenCalledOnce();
      expect(warn).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ code: 'trace_columns_unavailable' }));
    } finally {
      warn.mockRestore();
    }
  });
});
