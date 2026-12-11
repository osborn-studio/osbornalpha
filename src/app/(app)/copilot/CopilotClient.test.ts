import { act, createElement } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import market from '../../../../messages/en/market.json';
import { CopilotClient } from './CopilotClient';

afterEach(() => vi.unstubAllGlobals());

it('submits a question without a ticker using the selected method', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetch = vi.fn().mockImplementation((url: string) => Promise.resolve(url === '/api/copilot'
    ? new Response('data: {"type":"done"}\n\n')
    : Response.json({ artifacts: [] })));
  vi.stubGlobal('fetch', fetch);
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(createElement(NextIntlClientProvider, {
      locale: 'en', timeZone: 'UTC', messages: { market },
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
