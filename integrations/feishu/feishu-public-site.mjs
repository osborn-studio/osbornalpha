// Both chat navigation and the standalone workbook sender use these public destinations.
export const daoPlatformSite = 'https://daoplatform.ai';
const osbornSites = ['https://osbornalpha.com', 'https://www.osbornalpha.com'];
const allowedSites = [...osbornSites, daoPlatformSite];

export function publicSite(env) {
  if (env.FEISHU_PUBLIC_SITE_URL) {
    // Match the complete origin before URL parsing could normalize credentials or a path away.
    const value = env.FEISHU_PUBLIC_SITE_URL.toLowerCase().replace(/\/$/u, '');
    return allowedSites.includes(value) ? value : null;
  }
  // Preserve the original navigation defaults for connectors without a public override.
  if (!env.FEISHU_SIMULATION_ORIGIN) return osbornSites[0];
  try {
    const parsed = new URL(env.FEISHU_SIMULATION_ORIGIN);
    if (parsed.href === parsed.origin + '/' && osbornSites.includes(parsed.origin)) return parsed.origin;
  } catch { /* An invalid integration endpoint must never become a public link. */ }
  return null;
}
