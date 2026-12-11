import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { create, type ReactTestRenderer } from 'react-test-renderer';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en/common.json';
import zh from '../../../messages/zh/common.json';
import { FirstRunGuide } from './FirstRunGuide';

vi.mock('next/link', () => ({
  default: ({ children, ...props }: import('react').ComponentProps<'a'>) => createElement('a', props, children),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

function guide(locale: 'zh' | 'en', dismissedAt: string | null) {
  return createElement(NextIntlClientProvider, {
    locale,
    timeZone: 'UTC',
    messages: { common: locale === 'zh' ? zh : en },
    children: createElement(FirstRunGuide, { dismissedAt }),
  });
}

afterEach(() => vi.unstubAllGlobals());

it.each([
  ['zh', '从这里开始', '不再显示', '看当前宏观阶段', '打开一个行业', '查一家公司并加入跟踪'],
  ['en', 'Start here', 'Dismiss', 'See the macro stage', 'Open an industry', 'Look up a company and track it'],
] as const)('renders the ordered first-run steps in %s', (locale, heading, dismiss, ...steps) => {
  const html = renderToStaticMarkup(guide(locale, null));
  for (const label of [heading, dismiss, ...steps]) expect(html).toContain(label);
  expect([...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]))
    .toEqual(['#macro-stage', '/intel/industries', '/intel/companies']);
  for (const [control] of html.matchAll(/<(?:a|button)\b[^>]*>/g)) {
    expect(control).toContain('min-h-11');
  }
});

it('renders nothing if the profile already dismissed the guide', () => {
  expect(renderToStaticMarkup(guide('en', '2026-12-21T12:00:00Z'))).toBe('');
});

it.each([true, false])('only removes the guide after a successful POST (success=%s)', async ok => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const fetch = vi.fn().mockResolvedValue({ ok });
  vi.stubGlobal('fetch', fetch);
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(guide('en', null)); });
  try {
    await act(async () => { await tree.root.findByType('button').props.onClick(); });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/onboarding/dismiss', { method: 'POST' });
    if (ok) expect(tree.toJSON()).toBeNull();
    else expect(tree.root.findByType('button').props.disabled).toBe(false);
  } finally {
    await act(async () => tree.unmount());
  }
});
