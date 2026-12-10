import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import en from '../../../../messages/en/market.json';
import zh from '../../../../messages/zh/market.json';
import { RecentOutputs } from './RecentOutputs';

async function render(locale: string, market: typeof en, response: Response) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(NextIntlClientProvider, {
      locale, timeZone: 'UTC', messages: { market }, children: createElement(RecentOutputs),
    }));
  });
  const output = JSON.stringify(renderer.toJSON());
  await act(async () => renderer.unmount());
  expect(fetch.mock.calls[0]?.[0]).toMatch(/^\/api\/artifacts(?:\?|$)/);
  return output;
}

afterEach(() => vi.unstubAllGlobals());

it('lists the title, localized method, and date from the existing artifacts endpoint', async () => {
  const output = await render('en', en, Response.json({ artifacts: [{
    id: 'report-1', skill_id: 'hiphon-pm-deepdive', title: 'Research report',
    ticker: 'TEST', content_md: 'Report content', created_at: '2026-12-08T00:00:00Z',
  }] }));
  expect(output).toContain('Research report');
  expect(output).toContain('Single-stock deep dive');
  expect(output).toContain('2026-12-08');
});

it.each([
  ['zh', zh, '还没有产出。发送一个问题后，结果会保存在这里。'],
  ['en', en, 'No outputs yet. Send a question and the result will be saved here.'],
] as const)('shows the empty state in %s', async (locale, market, empty) => {
  expect(await render(locale, market, Response.json({ artifacts: [] }))).toContain(empty);
});

it('distinguishes fetch failures from an empty archive', async () => {
  const output = await render('en', en, new Response(null, { status: 500 }));
  expect(output).toContain('Could not load recent outputs.');
  expect(output).not.toContain('No outputs yet.');
});
