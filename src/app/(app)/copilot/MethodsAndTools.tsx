import Link from 'next/link';
import type { Route } from 'next';
import { useLocale, useTranslations } from 'next-intl';
import { DCF_METHOD_ID, DCF_TOOL_NAME, METHODS, localizeMethod } from '@/lib/agent/methods/registry';
import { TOOLS } from '@/lib/agent/tools';

export function MethodsAndTools() {
  const t = useTranslations('market.copilot');
  const locale = useLocale();
  const hasDcf = TOOLS.some(({ name }) => name === DCF_TOOL_NAME);

  return (
    <section id="methods" aria-labelledby="methods-heading" className="scroll-mt-24 rounded-md border border-border bg-bg-elevated p-4">
      <h2 id="methods-heading" className="text-lg font-semibold">{t('methodsHeading')}</h2>
      <h3 className="mb-2 mt-4 text-sm font-semibold text-text-dim">{t('methodsLabel')}</h3>
      <ul className="grid gap-2 lg:grid-cols-2">
        {METHODS.filter(({ id }) => id !== DCF_METHOD_ID || hasDcf).map((entry) => {
          const { id, name, description, href } = localizeMethod(entry, locale);
          return (
            <li key={id} className="rounded-md border border-border bg-bg-card p-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <Link href={href as Route} className="font-semibold hover:underline">{name}</Link>
                <span className="text-xs text-text-dim">{t(id === DCF_METHOD_ID ? 'filingFacts' : 'unarchived')}</span>
              </div>
              <p className="mt-1 text-xs text-text-dim">{description}</p>
            </li>
          );
        })}
      </ul>
      <h3 className="mb-2 mt-4 text-sm font-semibold text-text-dim">{t('toolsLabel')}</h3>
      <ul className="flex flex-wrap gap-2">
        {TOOLS.filter(({ name }) => name !== DCF_TOOL_NAME).map(({ name }) => (
          <li key={name} className="flex flex-wrap items-baseline gap-x-2 rounded-md border border-border px-2 py-1 text-xs">
            <code>{name}</code>
            <span className="text-text-dim">{t('unarchived')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
