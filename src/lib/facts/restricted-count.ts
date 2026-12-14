import type {ViewerLevel} from '../sources/audience';
import {getAdminSupabase} from '../supabase/admin';
import {supabaseFactsDb} from './db';
import {factsPage, metricsPage, type FactsQuery, type MetricsQuery} from './public-query';
import {filterByFiling} from './public-route';

// Server-only. Historical metrics are computed in TypeScript, so a table count
// cannot reproduce their inputs, natural-key limits or lineage selection.
// Never return the service client's rows, conflict metadata or error details.
export async function restrictedCount(viewer: Exclude<ViewerLevel,'admin'>, query: FactsQuery | MetricsQuery): Promise<number> {
  try {
    const db = supabaseFactsDb(getAdminSupabase());
    if (query.kind === 'facts') {
      const {rows, filings} = await factsPage(db, query);
      return rows.length - filterByFiling(rows, filings, viewer, row => [row]).visible.length;
    }
    const {rows, filings} = await metricsPage(db, query);
    return rows.length - filterByFiling(rows, filings, viewer, row => row.inputs).visible.length;
  } catch {
    throw new Error('restricted_count_failed');
  }
}
