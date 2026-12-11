import 'server-only';
import { getFeishuAccountConfig } from '@/lib/feishu/integration-auth';

export function groupReportAccess(userId: string) {
  const config = getFeishuAccountConfig();
  if (!config) return { status: 'group_not_configured' } as const;
  if (userId.toLowerCase() !== config.ownerId) return { status: 'group_access_denied' } as const;
  return { status: 'allowed', analystIds: config.analysts.values() } as const;
}
