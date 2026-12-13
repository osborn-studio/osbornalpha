import { requireUser } from '@/lib/analyst/store';
import { groupReportAccess } from '@/lib/analyst/report-access';
import { AnalystOverviewClient } from './AnalystOverviewClient';

export const dynamic = 'force-dynamic';

export default async function AnalystOverviewPage() {
  const viewer = await requireUser().catch(() => null);
  const canViewGroupReport = viewer !== null && groupReportAccess(viewer.userId).status === 'allowed';
  return <AnalystOverviewClient canViewGroupReport={canViewGroupReport} />;
}
