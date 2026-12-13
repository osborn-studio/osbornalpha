import { expect, it } from 'vitest';
import { PLAN_LIMITS } from './quota';
import { proPriceDisplay, publicLimitRows } from './public-limits';

const prices = {
  NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH: ' ¥88 ',
  NEXT_PUBLIC_PRO_PRICE_DISPLAY_EN: ' $12 ',
};

it('lists the assistant and macro explanations while topics are closed', () => {
  expect(publicLimitRows({ topicsOpen: false })).toEqual([
    { feature: 'copilot', free: PLAN_LIMITS.free.copilot, pro: PLAN_LIMITS.pro.copilot },
    { feature: 'perspectives', free: PLAN_LIMITS.free.perspectives, pro: PLAN_LIMITS.pro.perspectives },
  ]);
});

it('adds the topic summary limits without listing frozen features', () => {
  expect(publicLimitRows({ topicsOpen: true })).toEqual([
    { feature: 'copilot', free: PLAN_LIMITS.free.copilot, pro: PLAN_LIMITS.pro.copilot },
    { feature: 'perspectives', free: PLAN_LIMITS.free.perspectives, pro: PLAN_LIMITS.pro.perspectives },
    { feature: 'topic_summary', free: PLAN_LIMITS.free.topic_summary, pro: PLAN_LIMITS.pro.topic_summary },
  ]);
});

it('returns the trimmed display price for each locale when both are configured', () => {
  expect(proPriceDisplay(prices, 'zh')).toBe('¥88');
  expect(proPriceDisplay(prices, 'en')).toBe('$12');
});

it.each([
  {},
  { NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH: '¥88' },
  { NEXT_PUBLIC_PRO_PRICE_DISPLAY_EN: '$12' },
  { ...prices, NEXT_PUBLIC_PRO_PRICE_DISPLAY_EN: '  ' },
  { ...prices, NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH: '  ' },
])('withholds the price in both locales with incomplete config %j', (env) => {
  expect(proPriceDisplay(env, 'zh')).toBeNull();
  expect(proPriceDisplay(env, 'en')).toBeNull();
});
