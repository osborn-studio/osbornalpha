import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import TrackRecordPage from '@/app/track-record/page';
import type { TrJudgment } from '@/lib/judgments/track-record/types';
import trackRecord from '../../../messages/zh/trackRecord.json';
import landing from '../../../messages/zh/landing.json';
import judgments from '../../../messages/zh/judgments.json';

const messages = { trackRecord, landing, judgments };
const read = vi.fn<() => Promise<TrJudgment[]>>();
vi.mock('next-intl/server', () => ({
  getLocale: async () => 'zh',
  getTranslations: async () => createTranslator({ locale: 'zh', messages, namespace: 'trackRecord' }),
}));
vi.mock('@/lib/supabase/server', () => ({ serverIsSupabaseConfigured: () => false }));
vi.mock('@/lib/judgments/track-record/reads', () => ({
  trackRecordReads: () => ({
    judgments: read, settlements: async () => [], hiddenMethods: async () => [],
    calibration: async () => null, digests: async () => [],
  }),
}));

async function render(params = {}) {
  const children = await TrackRecordPage({ searchParams: Promise.resolve(params) });
  return renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: 'zh', messages, timeZone: 'UTC', children }));
}

afterEach(() => { vi.unstubAllEnvs(); read.mockReset(); });

it.each(['0', '1'])('stops before querying when page is off and ledger=%s', async ledger => {
  vi.stubEnv('TRACK_RECORD_LEDGER_ENABLED', ledger);
  vi.stubEnv('TRACK_RECORD_ENABLED', '0');
  await expect(render()).rejects.toThrow(/404/);
  expect(read).not.toHaveBeenCalled();
});

it('distinguishes failed reads from a successful empty record', async () => {
  vi.stubEnv('TRACK_RECORD_ENABLED', '1');
  read.mockRejectedValueOnce(new Error('unavailable')).mockResolvedValueOnce([]);
  const error = await render();
  expect(error).toContain(trackRecord.s_err_t);
  expect(error).not.toContain(trackRecord.sum_h);
  expect(error.replace(/<[^>]+>/g, '')).not.toMatch(/\d/);
  const empty = await render();
  for (const text of [...Object.values(trackRecord.disc), trackRecord.sum_h, trackRecord.s_empty_t]) expect(empty).toContain(text);
  expect(empty).not.toContain('/pricing');
});

it('filters the calendar and rows together and retains the query on language change', async () => {
  vi.stubEnv('TRACK_RECORD_ENABLED', '1');
  read.mockResolvedValue(['CN', 'US'].map(subject_key => ({
    judgment_id: subject_key, subject_type: 'macro_region', subject_key, methodology_id: 'macro_regime',
    methodology_version: 'v2', as_of: '2026-11-01', registered_at: '2026-11-01T00:00:00Z',
    retrospective: false, abstained: false, abstain_reason: null, selected: 'recovery',
    reference_period: '2026-11', condition_text: null, settle_after: '2099-01-01T00:00:00Z', settle_by: '2099-01-31T00:00:00Z',
  })));
  const html = await render({ subject: 'CN', year: '2026' });
  expect(html).toContain('/en/track-record?subject=CN&amp;year=2026');
  expect(html).toContain('中国 2026-11');
  expect(html).not.toContain('美国 2026-11');
  expect(html.match(/aria-expanded="false"/g)).toHaveLength(1);
  const missing = await render({ year: '2025' });
  expect(missing).toContain(trackRecord.no_match);
  expect(missing).not.toContain(trackRecord.due_h);
});

it('lists abstentions with a readable reason and each registration’s own method version', async () => {
  const { UnitDetail } = await import('./UnitDetail');
  const { buildUnits } = await import('@/lib/judgments/track-record/units');
  const rows = ['v2', 'v3'].map(methodology_version => ({
    judgment_id: methodology_version, subject_type: 'macro_region', subject_key: 'US',
    methodology_id: 'macro_regime', methodology_version, as_of: '2026-11-01',
    registered_at: '2026-11-01T00:00:00Z', retrospective: false, abstained: true,
    abstain_reason: 'snapshot_not_published', selected: null, reference_period: null,
    condition_text: null, settle_after: null, settle_by: null,
  }));
  const unit = buildUnits(rows, [], '2026-12-01').units[0];
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, {
    locale: 'zh', messages, timeZone: 'UTC', children: createElement(UnitDetail, { unit }),
  }));
  expect(html).toContain('快照尚未发布');
  for (const row of rows) expect(html).toContain('/intel/methods/macro_regime/' + row.methodology_version);
});
