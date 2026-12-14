import { mayServe } from '@/lib/sources/audience';
import { supabaseCompanyDb } from '@/lib/company/db';
import { supabaseTableClient } from '@/lib/db/table-client';
import { utcDate } from '@/lib/facts/public-route';
import { supabaseIndustryDb } from '@/lib/industry/db';
import { SCHEME_VERSION } from '@/lib/industry/read';
import { supabaseVendorIndustryDb } from '@/lib/industry/vendor/db';
import { cnListClassification } from '@/lib/industry/vendor/page-read';
import { supabaseMacroDb } from '@/lib/macro/db';
import { seriesById } from '@/lib/macro/series-registry';
import { getAnonSupabase } from '@/lib/supabase/anon';

const SERIES_ID = 'US_CPI_YOY';
function publicFigure() {
  const definition = seriesById(SERIES_ID);
  const input = definition?.derive && seriesById(definition.derive.from);
  return !!definition?.source && !!input?.source
    && mayServe(definition.source.adapter, 'macro_series', 'anon')
    && mayServe(input.source.adapter, 'macro_series', 'anon');
}
const publicShenwan = () => mayServe('gildata', 'industry_classification', 'anon');
export const LANDING_CACHE_SECONDS = 600;

type Unavailable = { status: 'unavailable' };
export type LandingFigure = {
  status: 'ok';
  seriesId: typeof SERIES_ID;
  value: number;
  unit: 'percent';
  observationPeriod: string;
  publisher: string;
  fetchedAt: string;
  contentHash: string;
  sourceUrl: string;
};
export type LandingCount = { status: 'ok'; count: number; asOf: string };
export type LandingIndustryCount = LandingCount & { sic: number; shenwan: number | null };
export type LandingPayload = {
  figure: LandingFigure | Unavailable;
  coverage: {
    macroSeries: LandingCount | Unavailable;
    industries: LandingIndustryCount | Unavailable;
    companies: LandingCount | Unavailable;
  };
};

type FigureRead = Omit<LandingFigure, 'status' | 'seriesId'> & { seriesId: string };
type CountRead = Omit<LandingCount, 'status'>;
type IndustryCountRead = Omit<LandingIndustryCount, 'status' | 'count'>;

export type LandingDeps = {
  figure: (seriesId: typeof SERIES_ID) => Promise<FigureRead | null>;
  macroSeries: () => Promise<CountRead | null>;
  industries: () => Promise<IndustryCountRead | null>;
  companies: () => Promise<CountRead | null>;
};

const unavailable: Unavailable = { status: 'unavailable' };

async function readPart<T>(read: () => Promise<T | null>): Promise<T | Unavailable> {
  try {
    return await read() ?? unavailable;
  } catch {
    return unavailable;
  }
}

async function readCount(read: () => Promise<CountRead | null>) {
  return readPart<LandingCount>(async () => {
    const item = await read();
    if (!item || !Number.isSafeInteger(item.count) || item.count < 0 || !Number.isFinite(Date.parse(item.asOf))) return null;
    return { status: 'ok', count: item.count, asOf: item.asOf };
  });
}

export async function readLanding(deps: LandingDeps): Promise<LandingPayload> {
  const [figure, macroSeries, industries, companies] = await Promise.all([
    readPart<LandingFigure>(async () => {
      if (!publicFigure()) return null;
      const item = await deps.figure(SERIES_ID);
      if (!item || item.seriesId !== SERIES_ID || item.unit !== 'percent' || !Number.isFinite(item.value)) return null;
      const { value, observationPeriod, publisher, fetchedAt, contentHash, sourceUrl } = item;
      return { status: 'ok', seriesId: SERIES_ID, value, unit: 'percent', observationPeriod, publisher, fetchedAt, contentHash, sourceUrl };
    }),
    readCount(deps.macroSeries),
    readPart<LandingIndustryCount>(async () => {
      const item = await deps.industries();
      if (!item || !Number.isSafeInteger(item.sic) || item.sic < 0 || !Number.isFinite(Date.parse(item.asOf))) return null;
      const { sic, asOf } = item;
      const shenwan = publicShenwan() && item.shenwan !== null && Number.isSafeInteger(item.shenwan) && item.shenwan > 0 ? item.shenwan : null;
      return { status: 'ok', count: sic + (shenwan ?? 0), sic, shenwan, asOf };
    }),
    readCount(deps.companies),
  ]);
  return { figure, coverage: { macroSeries, industries, companies } };
}

async function readFigure(seriesId: typeof SERIES_ID): Promise<FigureRead | null> {
  const definition = seriesById(seriesId);
  if (seriesId !== SERIES_ID || definition?.status !== 'active' || definition.unit !== 'pct'
    || definition.source?.rights !== 'public_domain' || definition.derive?.kind !== 'yoy_from_index') return null;

  // These methods all use the RLS-backed side of the adapter. Do not supply a privileged client.
  const anon = getAnonSupabase();
  const db = supabaseMacroDb({ admin: anon, anon });
  const [observation] = await db.latestObservations([seriesId], { asOf: new Date().toISOString() });
  if (observation?.series_id !== seriesId || !observation.derived_from) return null;

  // The derived observation has no receipt of its own. Use the archived index reading
  // for this observation period, not the prior-year comparison or a newer index vintage.
  const inputs = await db.observationsByIds(observation.derived_from);
  const current = inputs.find(input => input.series_id === definition.derive?.from && input.period_end === observation.period_end);
  if (!current?.retrieval_id) return null;
  const receipt = await db.retrieval(current.retrieval_id);
  if (!receipt || !/^[a-f0-9]{64}$/.test(receipt.sha256) || !Number.isFinite(Date.parse(receipt.fetched_at))) return null;
  const url = new URL(receipt.fetch_url);
  if (url.protocol !== 'https:' || url.host !== definition.source.fetchHost || url.username || url.password
    || url.pathname !== '/graph/fredgraph.csv' || url.searchParams.get('id') !== definition.source.seriesKey
    || [...url.searchParams.keys()].some(key => key !== 'id' && key !== 'cosd') || url.hash) return null;

  return {
    seriesId, value: Number(observation.value_text), unit: 'percent',
    observationPeriod: observation.period_end.slice(0, 7), publisher: 'BLS via FRED',
    fetchedAt: receipt.fetched_at, contentHash: receipt.sha256, sourceUrl: url.href,
  };
}

// Share successful reads between the two entry points. At expiry, wait for a fresh read.
// Failures and missing evidence do not extend the life of a previously cached value.
function cached<T>(read: () => Promise<T | null>) {
  let pending: Promise<T | null> | undefined;
  let entry: { expires: number; value: T } | undefined;
  return async (): Promise<T | null> => {
    if (entry && Date.now() < entry.expires) return entry.value;
    entry = undefined;
    pending ??= read().then(value => {
      if (value !== null) entry = { expires: Date.now() + LANDING_CACHE_SECONDS * 1000, value };
      return value;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

const readLicensedFigure = cached(() => readFigure(SERIES_ID));

export const landingDeps: LandingDeps = {
  figure: async seriesId => seriesId === SERIES_ID && publicFigure() ? readLicensedFigure() : null,
  macroSeries: cached(async () => ({
    count: await supabaseTableClient(getAnonSupabase()).count('macro_series', { status: 'active', alias_of: null }),
    asOf: utcDate(new Date()),
  })),
  industries: cached(async () => {
    const anon = getAnonSupabase();
    const [sic, shenwan] = await Promise.all([
      supabaseIndustryDb(anon).classificationTree('sic', SCHEME_VERSION.sic).then(rows => rows.length),
      // The vendor store may not permit anonymous reads. Never retry with a privileged client.
      !publicShenwan() ? null : Promise.resolve().then(async () => {
        const db = supabaseVendorIndustryDb(anon);
        const levels = await Promise.all(([1, 2, 3] as const).map(level => cnListClassification(db, level)));
        return levels.reduce((count, level) => count + (level?.universe.length ?? 0), 0) || null;
      }).catch(() => null),
    ]);
    return { sic, shenwan, asOf: utcDate(new Date()) };
  }),
  companies: cached(async () => {
    const { total } = await supabaseCompanyDb(getAnonSupabase()).listCoverage(
      { market: 'US' }, 'latest_available_date', { offset: 0, limit: 1 },
    );
    return { count: total, asOf: utcDate(new Date()) };
  }),
};
