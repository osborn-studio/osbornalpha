import { sha256Hex } from '@/lib/evidence/hash';
import { redactSecrets } from './runs';

export interface TraceDb {
  from(table: string): any;
}

export type StepKind = 'system_prompt' | 'model_turn' | 'tool_call' | 'tool_result';

export interface ProvenanceSummary {
  total: number;
  sourced: number;
  derived: number;
  live: number;
  unsourced: number;
  mismatch: number;
}

export interface CitationRow {
  ordinal: number;
  char_start: number | null;
  char_end: number | null;
  number_text: string;
  class: 'sourced' | 'derived' | 'live' | 'unsourced' | 'mismatch';
  check_result: 'ok' | 'mismatch' | 'unknown_handle' | 'unresolved' | 'bad_expr' | 'unmarked';
  handle: string | null;
  ref: unknown | null;
  ref_hash: string | null;
  grade: 'value' | 'file' | null;
  source_value_text: string | null;
  source_unit: string | null;
  expr: string | null;
  inputs: unknown | null;
  live_source: string | null;
  live_fetched_at: string | null;
}

interface RunIds { runId: string; userId: string }
interface StepRow {
  run_id: string;
  user_id: string;
  seq: number;
  kind: StepKind;
  name: string | null;
  payload: unknown;
  payload_sha256: string;
}

const MAX_BYTES = 64 * 1024;
const BATCH_SIZE = 200;

function snapshot(payload: unknown) {
  const text = JSON.stringify(payload, (_, value) =>
    typeof value === 'string' ? redactSecrets(value) : value);
  const payload_sha256 = sha256Hex(text);
  if (Buffer.byteLength(text) <= MAX_BYTES) return { payload: JSON.parse(text), payload_sha256 };
  // encodeInto consumes only complete code points and reports the UTF-16 slice length.
  const { read } = new TextEncoder().encodeInto(text, new Uint8Array(MAX_BYTES));
  return { payload: { truncated: true, head: text.slice(0, read) }, payload_sha256 };
}

function warn(runId: string) {
  console.warn('ai run trace write failed', { run_id: runId, code: 'storage_unavailable' });
}

async function tryWrite(runId: string, write: () => PromiseLike<{ error: unknown }>): Promise<boolean> {
  try {
    const { error } = await write();
    if (!error) return true;
  } catch {
    // Storage exceptions may contain request data.
  }
  warn(runId);
  return false;
}

export function createTraceWriter(db: TraceDb, { runId, userId }: RunIds) {
  let seq = 0;
  let skipped = 0;
  const queue: StepRow[] = [];
  return {
    step(kind: StepKind, name: string | null, payload: unknown): void {
      const position = seq++;
      try {
        queue.push({ run_id: runId, user_id: userId, seq: position, kind, name, ...snapshot(payload) });
      } catch {
        skipped++;
        warn(runId);
      }
    },
    async flush() {
      const rows = queue.splice(0);
      let failed = skipped;
      skipped = 0;
      let written = 0;
      for (let i = 0; i < rows.length; i += BATCH_SIZE) {
        const batch = rows.slice(i, i + BATCH_SIZE);
        if (await tryWrite(runId, () => db.from('ai_run_steps').insert(batch))) written += batch.length;
        else failed += batch.length;
      }
      return { written, failed };
    },
  };
}

export async function writeCitations(db: TraceDb, { runId, userId }: RunIds, rows: CitationRow[]) {
  if (!rows.length) return { written: 0, failed: false };
  const ok = await tryWrite(runId, () => db.from('ai_run_citations').insert(
    rows.map(row => ({ ...row, run_id: runId, user_id: userId })),
  ));
  return { written: ok ? rows.length : 0, failed: !ok };
}

export async function writeProvenanceSummary(
  db: TraceDb, runId: string, summary: ProvenanceSummary, contract: string,
) {
  const ok = await tryWrite(runId, () => db.from('ai_runs').update({
    provenance_summary: summary,
    citation_contract: contract,
  }).eq('id', runId));
  return { ok };
}
