import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import portfolio from '../../../../messages/en/portfolio.json';
import market from '../../../../messages/en/market.json';
import components from '../../../../messages/en/components.json';
import settings from '../../../../messages/en/settings.json';
import { CopilotClient } from './CopilotClient';

vi.mock('@/lib/analytics/client', () => ({ trackEvent: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => true }));

afterEach(() => vi.unstubAllGlobals());

it('submits a question without a ticker using the selected method', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetch = vi.fn().mockImplementation((url: string) => Promise.resolve(url === '/api/copilot'
    ? new Response('data: {"type":"done"}\n\n')
    : url === '/api/usage/today'
      ? Response.json({ usage: {}, cost: { usedMicrormb: 0, capUsedMicrormb: 0, limitMicrormb: 0 }, byoCalls: 0 })
      : Response.json({ artifacts: [] })));
  vi.stubGlobal('fetch', fetch);
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(NextIntlClientProvider, {
      locale: 'en', timeZone: 'UTC', messages: { market, components, settings, portfolio },
      children: createElement(CopilotClient, { showRecentOutputs: true }),
    }));
  });
  try {
    const select = renderer.root.findByType('select');
    expect(select.props.value).toBe('general-qa');
    expect(select.findAllByType('option').map((option) => option.props.value)).toEqual([
      'general-qa', 'company-diligence', 'john-cameron-5step',
    ]);
    const question = renderer.root.findByType('textarea');
    await act(async () => question.props.onChange({ target: { value: 'What can affect cash flow?' } }));
    await act(async () => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} }));
    await act(async () => select.props.onChange({ target: { value: 'company-diligence' } }));
    await act(async () => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} }));
    expect(fetch.mock.calls.filter(([url]) => url === '/api/copilot').map(([, init]) => JSON.parse(init.body))).toEqual([
      { question: 'What can affect cash flow?', methodId: 'general-qa' },
      { question: 'What can affect cash flow?', methodId: 'company-diligence' },
    ]);
  } finally {
    await act(async () => renderer.unmount());
  }
});

async function renderCopilot(
  props: Parameters<typeof CopilotClient>[0],
  responses: Partial<Record<string, () => Response>> = {},
) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetch = vi.fn(async (...[url]: [string, RequestInit?]) => responses[url]?.() ?? (url === '/api/usage/today'
    ? Response.json({ usage: {}, cost: { usedMicrormb: 0, capUsedMicrormb: 0, limitMicrormb: 0 }, byoCalls: 0 })
    : Response.json({ artifacts: [] })));
  vi.stubGlobal('fetch', fetch);
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(NextIntlClientProvider, {
      locale: 'en', timeZone: 'UTC', messages: { market, components, settings, portfolio },
      children: createElement(CopilotClient, props),
    }));
  });
  return {
    renderer, fetch, unmount: () => act(async () => renderer.unmount()),
    requests: () => fetch.mock.calls.filter(([url]) => url === '/api/copilot')
      .map(([, init]) => JSON.parse(init?.body as string)),
  };
}

const sse = (...events: object[]) => new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''));

it('uses five-step for a bare ticker unless the form explicitly selects a method', async () => {
  const { renderer, requests, unmount } = await renderCopilot({ showRecentOutputs: true });
  try {
    await act(async () => renderer.root.findByType('input').props.onChange({ target: { value: ' TEST ' } }));
    const submit = () => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} });
    await act(async () => submit());
    await act(async () => renderer.root.findByType('select').props.onChange({ target: { value: 'general-qa' } }));
    await act(async () => submit());
    expect(requests()).toEqual([
      { ticker: 'TEST', methodId: 'john-cameron-5step' },
      { ticker: 'TEST', methodId: 'general-qa' },
    ]);
  } finally {
    await unmount();
  }
});

it('uses five-step for a history chip when no method was explicitly selected', async () => {
  vi.stubGlobal('window', {
    localStorage: { getItem: () => JSON.stringify([{ ticker: 'TEST', rating: 'legacy-rating', at: '2026-12-08' }]) },
  });
  const { renderer, requests, unmount } = await renderCopilot({ showRecentOutputs: true });
  try {
    const chip = renderer.root.findAllByType('button').find(button => button.props.type === 'button' && button.children.includes('TEST'));
    expect(chip).toBeDefined();
    expect(JSON.stringify(renderer.toJSON())).not.toContain('legacy-rating');
    await act(async () => chip!.props.onClick());
    expect(requests()).toEqual([{ ticker: 'TEST', methodId: 'john-cameron-5step' }]);
  } finally {
    await unmount();
  }
});

it.each([
  ['hiphon-pm-deepdive', false],
  ['john-cameron-5step', true],
] as const)('shows a legacy %s rating and adoption only for a decision method', async (methodId, visible) => {
  const verdict = { ticker: 'TEST', rating: 'legacy-rating', position_pct: 3 };
  const { renderer, unmount } = await renderCopilot({ initialTicker: 'TEST', methodId }, {
    '/api/copilot': () => sse(
      { type: 'run', run_id:'11111111-1111-4111-8111-111111111111' },
      { type: 'token', text: 'Report conclusion.\n```json\n' + JSON.stringify(verdict) + '\n```' },
      { type: 'verdict', data: verdict }, { type: 'done' },
    ),
  });
  try {
    const output = JSON.stringify(renderer.toJSON());
    expect(output).toContain('Report conclusion.');
    expect(output.includes('legacy-rating')).toBe(visible);
    expect(output.includes('Confirm decision')).toBe(visible);
  } finally {
    await unmount();
  }
});

it('reloads usage once the copilot run completes', async () => {
  let used = 0;
  const { renderer, fetch, unmount } = await renderCopilot({ showRecentOutputs: true }, {
    '/api/usage/today': () => Response.json({
      usage: { copilot: { used, limit: 20 }, perspectives: { used: 2, limit: 5 } }, byoCalls: 0,
      cost: { usedMicrormb: 0, capUsedMicrormb: 0, limitMicrormb: 0, currency: 'CNY' },
    }),
    '/api/copilot': () => { used++; return sse({ type: 'done' }); },
  });
  try {
    const usageRequests = () => fetch.mock.calls.filter(([url]) => url === '/api/usage/today');
    expect(usageRequests()).toHaveLength(1);
    expect(JSON.stringify(renderer.toJSON())).toContain('0/20');
    expect(JSON.stringify(renderer.toJSON())).toContain('Macro explanations');
    await act(async () => renderer.root.findByType('input').props.onChange({ target: { value: 'TEST' } }));
    expect(usageRequests()).toHaveLength(1);
    await act(async () => renderer.root.findByType('form').props.onSubmit({ preventDefault() {} }));
    expect(usageRequests()).toHaveLength(2);
    expect(JSON.stringify(renderer.toJSON())).toContain('1/20');
  } finally {
    await unmount();
  }
});
