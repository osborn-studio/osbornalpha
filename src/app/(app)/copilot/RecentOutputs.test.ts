import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import research from '../../../../messages/en/research.json';
import en from '../../../../messages/en/market.json';
import zh from '../../../../messages/zh/market.json';
import { RecentOutputs } from './RecentOutputs';

async function render(locale: string, market: typeof en, response: Response,withCitations=false) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(NextIntlClientProvider, {
      locale, timeZone: 'UTC', messages: { market, research }, children: createElement(RecentOutputs,{withCitations}),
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
    id: 'report-1', skill_id: 'hiphon-pm-deepdive', title: 'Hiphon PM 深度研究 · TEST',
    ticker: 'TEST', content_md: 'Report content\n```text\nEvidence block\n```\n```json\n{"rating":"buy","position_pct":3}\n```', created_at: '2026-12-08T00:00:00Z',
  }] }));
  expect(output).toContain('Single-stock deep dive · TEST');
  expect(output).toContain('Report content');
  expect(output).toContain('Evidence block');
  expect(output).not.toMatch(/Hiphon|position_pct|rating/);
  expect(output).toContain('Single-stock deep dive');
  expect(output).toContain('2026-12-08');
});

it.each([
  ['zh', zh, '还没有产出。研究报告类方法的结果会保存在这里。'],
  ['en', en, 'No outputs yet. Results from report-type methods are saved here.'],
] as const)('shows the empty state in %s', async (locale, market, empty) => {
  expect(await render(locale, market, Response.json({ artifacts: [] }))).toContain(empty);
});

it('distinguishes fetch failures from an empty archive', async () => {
  const output = await render('en', en, new Response(null, { status: 500 }));
  expect(output).toContain('Could not load recent outputs.');
  expect(output).not.toContain('No outputs yet.');
});

it('reuses archived annotations and falls back for invalid spans',async()=>{
 const citations={answer:{text:'42',citations:[{start:0,end:2,ordinal:0,class:'unsourced',check:'unmarked'}]},
   provenance:{sources:[],summary:{total:1,sourced:0,derived:0,live:0,unsourced:1,mismatch:0}}};
 const response=()=>Response.json({artifacts:[{id:'demo',skill_id:'general-qa',title:'Title',content_md:'42',created_at:'2026-12-01',params:{citations}}]});
 expect(await render('en',en,response(),true)).toContain('data-prov');
 citations.answer.citations[0].end=5;
 expect(await render('en',en,response(),true)).not.toContain('data-prov');
});
