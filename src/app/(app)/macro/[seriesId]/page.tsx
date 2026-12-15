// /macro/[seriesId] — indicator detail (spec §3.3). Server component: registry whitelist; data loads client-side.
import { displayAccess } from '@/lib/sources/display';
import { viewerLevel } from '@/lib/sources/audience';
import { seriesAllowed } from '@/lib/macro/audience';
import { AudienceMarker } from '@/components/DataRights';
import { RestrictedCards } from '@/components/macro/RestrictedCards';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { IndicatorDetail } from '@/components/macro/IndicatorDetail';
import { seriesById } from '@/lib/macro/series-registry';

// Auth-gated server component — must render dynamically per request (see briefs/page.tsx).
export const dynamic = 'force-dynamic';

export default async function MacroSeriesPage({ params }: { params: Promise<{ seriesId: string }> }) {
  const { seriesId } = await params;
  const def = seriesById(seriesId);
  if (!def || def.role === 'event_source') notFound();
  const access = displayAccess(await viewerLevel(), level => seriesAllowed(def.id, level));
  if (def.status === 'active' && !access.allowed) {
    return <RestrictedCards ids={[def.id]} region={def.region} access={{[def.id]:access}} />;
  }
  const t = await getTranslations('macro');
  return (
    <div className="space-y-3">
      <div className="flex items-center"><Link href={`/macro?region=${def.region}&tab=indicators`} className="text-sm">{t('page.back')}</Link><AudienceMarker access={access} /></div>
      <IndicatorDetail seriesId={def.id} />
    </div>
  );
}
