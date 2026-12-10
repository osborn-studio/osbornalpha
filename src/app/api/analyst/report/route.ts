import { NextResponse } from 'next/server';
import { requireUser } from '@/lib/analyst/store';
import { loadAnalystReport } from '@/lib/analyst/report-store';
import { groupReportAccess } from '@/lib/analyst/report-access';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    const access = groupReportAccess(userId);
    if (access.status !== 'allowed') {
      return NextResponse.json({ error: access.status }, { status: access.status === 'group_not_configured' ? 503 : 403, headers });
    }
    const report = await loadAnalystReport(supabase, userId, access.analystIds, request.signal);
    return NextResponse.json(report, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === 'not authenticated') {
      return NextResponse.json({ error: 'unauthenticated' }, { status: 401, headers });
    }
    return NextResponse.json({ error: 'report_unavailable' }, { status: 503, headers });
  }
}
