// Read-only. Requires the sec_revenue_leaders migration and unpacked SEC submissions.
// No sync writer, storage upload, or apply mode. Only aggregate counts leave this process.
import { getAdminSupabase } from '../src/lib/supabase/admin';
import { readAllPages } from '../src/lib/securities/reconcile';
import { chinaListings, fetchListings, revenueLeaders } from '../src/lib/securities/sources/sec-universes';

async function main() {
  if (process.argv.length !== 2) throw new Error('No options supported');
  const asOf = new Date().toISOString().slice(0, 10);
  const rows = await fetchListings(asOf);
  const client = getAdminSupabase() as any;
  async function compare(universe: string, current: { ticker: string }[]) {
    const previous = await readAllPages<{ ticker: string }>(() =>
      client.from('security_universe_memberships').select('ticker').eq('universe', universe)
        .eq('source', 'nasdaq').eq('is_active', true).order('ticker'));
    const old = new Set(previous.map(row => row.ticker));
    const overlap = current.filter(row => old.has(row.ticker)).length;
    return { previous: universe, old: old.size, proposed: current.length, overlap,
      retained: old.size ? overlap / old.size : null };
  }
  console.log(JSON.stringify({
    asOf, listed: rows.length,
    us_sec_revenue_top500: await compare('nasdaq_top500', await revenueLeaders(rows, asOf)),
    us_china: await compare('us_china', await chinaListings(rows)),
  }, null, 2));
}

main().catch(() => {
  console.error('Comparison failed. Check SEC configuration, submissions coverage and database access.');
  process.exitCode = 1;
});
