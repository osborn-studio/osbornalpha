import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { pgTableClient } from '../../../src/lib/db/pg-table-client';
import { supabaseTableClient, TableError, type TableClient } from '../../../src/lib/db/table-client';
import { applyHkIssuers, loadHkIssuerInputs, planHkIssuers } from '../../../src/lib/ontology/backfill/hk-issuers';
import { backfillTimer, reportJson } from '../../../src/lib/ontology/backfill/report';
import { getAdminSupabase } from '../../../src/lib/supabase/admin';

async function main() {
  const { values } = parseArgs({ options: {
    apply: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, limit: { type: 'string' },
    'as-of': { type: 'string' }, 'database-url-env': { type: 'string' },
  } });
  const asOf = values['as-of'] ?? new Date().toISOString().slice(0,10);
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  const env = values['database-url-env'];
  if ((values.apply && values['dry-run']) ||
      (values.limit !== undefined && (!/^\d+$/.test(values.limit) || !Number.isSafeInteger(limit))) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) ||
      new Date(asOf).toISOString().slice(0,10) !== asOf ||
      (env !== undefined && !/^[A-Za-z_][A-Za-z_0-9]*$/.test(env))) {
    console.error('Usage: hk-issuers.ts [--dry-run | --apply] [--limit n] [--as-of YYYY-MM-DD] [--database-url-env NAME]');
    process.exitCode = 2;
    return;
  }

  const timer = backfillTimer();
  async function run(client: TableClient) {
    const input = await loadHkIssuerInputs(client);
    timer.loaded();
    const plan = planHkIssuers(input, asOf);
    const result = await applyHkIssuers(client, plan, { apply: values.apply, limit, onProgress: timer.onProgress });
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
  console.error('HkIssuers backfill failed', error instanceof TableError ? [error.table, error.op, error.code].join(' ') : '');
  process.exitCode = 1;
});
