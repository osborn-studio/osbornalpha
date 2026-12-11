'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

export function Disclaimer({ className }: { className?: string }) {
  const t = useTranslations('components.disclaimer');
  return (
    <div className={cn("mt-8 rounded-lg border border-border bg-bg-card p-4 text-xs leading-relaxed text-text-muted", className)}>
      <strong className="text-text-dim">{t('heading')}</strong>：{t('body')}
    </div>
  );
}
