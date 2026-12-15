import { parseArgs } from 'node:util';
import { Pool } from 'pg';
import { pgTableClient } from '../../../src/lib/db/pg-table-client';
import { supabaseTableClient, TableError } from '../../../src/lib/db/table-client';
import { applyDelistings, loadDelistingInputs, planDelistings, type DelistingClient } from '../../../src/lib/ontology/backfill/delistings';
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
    console.error('Usage: delistings.ts [--dry-run | --apply] [--limit n] [--as-of YYYY-MM-DD] [--database-url-env NAME]');
    process.exitCode = 2;
    return;
  }

  const timer = backfillTimer();
  async function run(client: DelistingClient) {
    const plan = planDelistings(await loadDelistingInputs(client, asOf));
    const report = await applyDelistings(client, plan, { apply: values.apply, limit, onProgress: timer.onProgress });
    console.log(reportJson(report));
    console.error(report.mode, ...Object.entries(report.counts).map(([key,n]) => key + '=' + n),
      'listed_past_delist_date=' + report.listed_past_delist_date.length);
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
      await run({ ...pgTableClient(pool), async delete(table, id) {
        await pool.query(table === 'listings' ? 'delete from public.listings where id=$1'
          : 'delete from public.instruments where id=$1', [id]);
      } });
    } finally {
      await pool.end();
    }
  } else {
    const admin = getAdminSupabase();
    await run({ ...supabaseTableClient(admin), async delete(table, id) {
      const { error } = await admin.from(table).delete().eq('id', id);
      if (error) throw new TableError('delete', table, error.message, error.code);
    } });
  }
}

// Connection errors can contain credentials. Never echo the input or driver message.
main().catch(error => {
  console.error('Delistings backfill failed', error instanceof TableError ? [error.table, error.op, error.code].join(' ') : '');
  process.exitCode = 1;
});
