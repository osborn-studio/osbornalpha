import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import en from '../../../../messages/en/analyst.json';
import AnalystOverviewPage from './page';

const current = vi.hoisted(() => ({ userId: '' }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/analyst/store', () => ({
  requireUser: async () => {
    if (!current.userId) throw new Error('not authenticated');
    return { userId: current.userId, supabase: {} };
  },
}));
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';

afterEach(() => vi.unstubAllEnvs());

it.each([['owner', owner, true], ['signed-in non-owner', other, false], ['guest', '', false]] as const)(
  'renders the group report link only for an allowed account (%s)',
  async (_case, userId, allowed) => {
    current.userId = userId;
    vi.stubEnv('FEISHU_SIMULATION_OWNER_ID', owner);
    vi.stubEnv('FEISHU_SIMULATION_INGEST_TOKEN', 'fixture'.repeat(8));
    vi.stubEnv('FEISHU_SIMULATION_ANALYSTS', JSON.stringify({ analyst: other }));
    const page = await AnalystOverviewPage();
    expect(page.props).toEqual({ canViewGroupReport: allowed });
    expect(JSON.stringify(page.props)).not.toContain(owner);
    const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: 'en', timeZone: 'UTC', messages: { analyst: en }, children: page }));
    expect(html.includes('href="/analyst/report"')).toBe(allowed);
  },
);
