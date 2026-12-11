import { PLAN_LIMITS } from './quota';

export type PublicLimitRow = { feature: 'copilot' | 'perspectives' | 'topic_summary'; free: number; pro: number };

export function publicLimitRows({ topicsOpen }: { topicsOpen: boolean }): PublicLimitRow[] {
  const features: PublicLimitRow['feature'][] = ['copilot', 'perspectives'];
  if (topicsOpen) features.push('topic_summary');
  return features.map(feature => ({
    feature,
    free: PLAN_LIMITS.free[feature],
    pro: PLAN_LIMITS.pro[feature],
  }));
}

export function proPriceDisplay(env: Record<string, string | undefined>, locale: 'zh' | 'en'): string | null {
  const zh = env.NEXT_PUBLIC_PRO_PRICE_DISPLAY_ZH?.trim();
  const en = env.NEXT_PUBLIC_PRO_PRICE_DISPLAY_EN?.trim();
  if (!zh || !en) return null;
  return locale === 'en' ? en : zh;
}
