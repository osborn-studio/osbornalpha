import { timingSafeEqual } from 'node:crypto';
import { supabaseTableClient } from '@/lib/db/table-client';
import { recordEntityMasterDrift } from '@/lib/ontology/drift';
import { getAdminSupabase } from '@/lib/supabase/admin';
import { NextResponse } from 'next/server';
import type { SecurityUniverse } from '@/lib/securities/model';
import { syncSecurityScopes } from '@/lib/securities/sync/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const REGION_SCOPES: Record<string, SecurityUniverse[]> = {
  asia: ['a_stock', 'a_exchange_fund', 'a_cb', 'hk_main'],
  us: ['sp500', 'nasdaq_top500', 'us_china'],
};

function authorized(auth: string | null, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(auth ?? '');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function run(request: Request): Promise<NextResponse> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'Cron unavailable' }, { status: 503 });
  if (!authorized(request.headers.get('authorization'), secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(request.url);
  const region = url.searchParams.get('region') ?? '';
  const scopes = REGION_SCOPES[region];
  if (!scopes) return NextResponse.json({ error: 'Invalid region' }, { status: 400 });

  const asOf = new Date().toISOString().slice(0, 10);
  const results = await syncSecurityScopes({ scopes, dryRun: false, asOf });
  const ok = results.every((result) => result.status === 'success');
  let drift = null;
  try {
    drift = await recordEntityMasterDrift({ tables: supabaseTableClient(getAdminSupabase()) });
  } catch (error) {
    console.error('Entity master drift unavailable', error);
  }
  const drift_ok = drift === null ? null : drift.total === (drift.byCategory.unknown_exchange ?? 0);
  return NextResponse.json({ ok, region, as_of: asOf, results, drift, drift_ok }, { status: 200 });
}

export async function GET(request: Request) {
  return run(request);
}

export async function POST(request: Request) {
  return run(request);
}
