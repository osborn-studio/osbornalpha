import { expect, it } from 'vitest';
import { requestRegion, platformProviders } from './region';

it.each(['US', 'HK', 'MO', 'TW', '', 'CN, US', undefined])('restricts %s to DeepSeek', country => {
  const headers = new Headers(country ? { 'x-vercel-ip-country': country } : {});
  expect(platformProviders(requestRegion(headers))).toEqual(['deepseek']);
});

it('allows the mainland platform list only for CN', () => {
  expect(platformProviders(requestRegion(new Headers({ 'x-vercel-ip-country': 'CN' }))))
    .toEqual(['deepseek', 'doubao', 'minimax_cn']);
});
