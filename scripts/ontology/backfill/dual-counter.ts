import { readFileSync } from 'node:fs';
import { parseDualCounters } from '../../../src/lib/entities/identifiers/hkex-list';
import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { pgTableClient } from '../../../src/lib/db/pg-table-client';
import { supabaseTableClient, TableError, type TableClient } from '../../../src/lib/db/table-client';
import { applyDualCounters, loadDualCounterInputs, planDualCounters } from '../../../src/lib/ontology/backfill/dual-counter';
import { backfillTimer, reportJson } from '../../../src/lib/ontology/backfill/report';
import { getAdminSupabase } from '../../../src/lib/supabase/admin';

async function main() {
  const { values } = parseArgs({ options: {
    apply: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, limit: { type: 'string' },
    'hkex-list': { type: 'string' }, 'database-url-env': { type: 'string' },
  } });
  const file = values['hkex-list'];
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  const env = values['database-url-env'];
  if ((values.apply && values['dry-run']) ||
      (values.limit !== undefined && (!/^\d+$/.test(values.limit) || !Number.isSafeInteger(limit))) ||
      !file ||
      (env !== undefined && !/^[A-Za-z_][A-Za-z_0-9]*$/.test(env))) {
    console.error('Usage: dual-counter.ts [--dry-run | --apply] [--limit n] --hkex-list <path> [--database-url-env NAME]');
    process.exitCode = 2;
    return;
  }

  const timer = backfillTimer();
  const workbook = parseDualCounters(readFileSync(file));
  async function run(client: TableClient) {
    const input = await loadDualCounterInputs(client, workbook);
    timer.loaded();
    const plan = planDualCounters(input);
    const result = await applyDualCounters(client, plan, { apply: values.apply, limit, onProgress: timer.onProgress });
    const report = { ...result, ...timer.summary() };
    console.log(reportJson(report));
    console.error(report.mode, ...Object.entries(report.counts).map(([key,n]) => key + '=' + n),
      'writes=' + report.writes, 'load_ms=' + report.load_ms, 'elapsed_ms=' + report.elapsed_ms);
    if (report.counts.errors) process.exitCode = 1;
  }

  if (env !== undefined) {
    const connectionString = process.env[env];
    if (!connectionString) {
      console.error('Missing database URL environment variable');
      process.exitCode = 2;
      return;
    }
    const pool = new Pool({ connectionString });
    try {
      await run(pgTableClient(pool));
    } finally {
      await pool.end();
    }
  } else {
    await run(supabaseTableClient(getAdminSupabase()));
  }
}

// Connection errors can contain credentials. Never echo the input or driver message.
main().catch(error => {
  console.error('Dual counter backfill failed', error instanceof TableError ? [error.table, error.op, error.code].join(' ') : '');
  process.exitCode = 1;
});
