import { useTranslations } from 'next-intl';

export function SourceNotice() {
  const t = useTranslations('market.copilot');
  return (
    <p role="note" className="rounded-md border border-border border-l-2 border-l-accent bg-bg-elevated px-4 py-3 text-sm text-text-dim">
      {t('sourceNotice')}
    </p>
  );
}
