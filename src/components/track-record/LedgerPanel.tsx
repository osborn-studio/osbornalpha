import { useTranslations } from 'next-intl';
import type { TrackRecordPayload } from '@/lib/judgments/track-record/payload';

export function LedgerPanel({ record }: { record: TrackRecordPayload }) {
  const t = useTranslations('trackRecord');
  const { ledger, hidden_methods, retrospective_excluded, ungrouped_count } = record;
  return (
    <>
      <section className="space-y-3 rounded-md border border-border bg-bg-elevated p-4 sm:p-5">
        <h2 className="text-lg font-semibold">{t('ledger_h')}</h2>
        <p className="text-text-dim">{t('ledger_sub')}</p>
        <dl className="grid gap-2 sm:grid-cols-[10rem_1fr] sm:items-center">
          <dt className="text-text-dim">{t('ledger.start')}</dt>
          <dd className="num">{ledger.first_day ?? '—'}</dd>
          <dt className="text-text-dim">{t('ledger.latest')}</dt>
          <dd className="num break-all">{ledger.latest ? `${ledger.latest.day} · sha256:${ledger.latest.digest}` : '—'}</dd>
          <dt className="text-text-dim">{t('ledger.branch')}</dt>
          <dd><a className="inline-flex min-h-11 items-center underline underline-offset-4" href={ledger.branch_url}>ledger-digests / digests.jsonl</a></dd>
          <dt className="text-text-dim">{t('ledger.verify')}</dt>
          <dd><code>npx tsx scripts/judgments/verify-ledger.ts</code></dd>
        </dl>
        <p className="text-xs text-text-dim">{t('l_note')}</p>
      </section>
      {hidden_methods.length > 0 && (
        <section className="space-y-2 rounded-md border border-dashed border-text-dim p-4">
          <h2 className="text-lg font-semibold">{t('hidden_h')}</h2>
          {hidden_methods.map(m => (
            <p key={m.methodology_id + '@' + m.version}>
              {t('hidden', { id: m.methodology_id, version: m.version, date: m.hidden_since?.slice(0, 10) ?? '—', n: m.n_judgments })}
            </p>
          ))}
        </section>
      )}
      {retrospective_excluded > 0 && <p>{t('retro', { n: retrospective_excluded })}</p>}
      {ungrouped_count > 0 && <p>{t('ungrouped', { n: ungrouped_count })}</p>}
    </>
  );
}
