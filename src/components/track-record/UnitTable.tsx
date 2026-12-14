'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { TrackRecordPayload } from '@/lib/judgments/track-record/payload';
import { day, minute } from '@/components/judgments/view-model';
import { StatusMark } from './StatusMark';
import { UnitDetail } from './UnitDetail';

const columns = ['region', 'month', 'claim', 'status', 'registered', 'due', 'changes', 'method'];

function UnitRow({ unit }: { unit: TrackRecordPayload['units'][number] }) {
  const t = useTranslations('trackRecord');
  const [open, setOpen] = useState(false);
  const j = unit.scoring?.judgment;
  const region = t(unit.subject_key.toLowerCase());
  const method = j ?? unit.revisions[0]?.judgment;
  const cells = [
    region, unit.reference_period, j?.selected ? t(`q.${j.selected}`) : '—',
    <StatusMark key="status" status={unit.status} />, minute(j?.registered_at), day(j?.settle_after),
    j ? unit.changes : '—', method ? `${method.methodology_id}@${method.methodology_version}` : '—',
  ];
  return (
    <tbody className="block rounded-md border border-border bg-bg-elevated p-3 lg:table-row-group lg:border-0">
      <tr className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:table-row lg:border-t lg:border-border">
        {cells.map((cell, i) => (
          <td key={columns[i]} className={`lg:px-1 lg:py-3 ${i < 2 ? 'font-semibold lg:font-normal' : ''} ${i === 3 ? 'order-first w-full lg:w-auto' : ''} ${i === 1 || i >= 4 ? 'num text-xs' : ''}`}>
            {i >= 4 && <span className="text-text-dim lg:hidden">{t(`cols.${columns[i]}`)} </span>}
            {cell}
          </td>
        ))}
        <td className="w-full lg:w-auto lg:py-1">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
            className="min-h-11 w-full rounded border border-border px-2 hover:bg-bg-hover">
            {t(open ? 'collapse' : 'expand')}<span className="sr-only"> {region} {unit.reference_period}</span>
          </button>
        </td>
      </tr>
      {open && <tr className="block lg:table-row"><td colSpan={9} className="block pt-3 lg:table-cell lg:pb-4"><UnitDetail unit={unit} /></td></tr>}
    </tbody>
  );
}

export function UnitTable({ units, filtered }: { units: TrackRecordPayload['units']; filtered: boolean }) {
  const t = useTranslations('trackRecord');
  return (
    <section className="space-y-3 lg:rounded-md lg:border lg:border-border lg:bg-bg-elevated lg:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t('list_h')}</h2>
        <span className="text-text-dim">{units.length} {t('total')}</span>
      </div>
      {units.length === 0 ? (
        filtered ? <p>{t('no_match')}</p> : <div><strong>{t('s_empty_t')}</strong><p>{t('s_empty_b')}</p></div>
      ) : (
        <table className="block w-full space-y-3 text-left lg:table lg:space-y-0">
          <caption className="sr-only">{t('list_h')}</caption>
          <thead className="hidden text-xs text-text-dim lg:table-header-group">
            <tr>
              {columns.map(key => <th key={key} scope="col" className="px-1 py-2 font-medium">{t(`cols.${key}`)}</th>)}
              <th scope="col"><span className="sr-only">{t('expand')}</span></th>
            </tr>
          </thead>
          {units.map(unit => <UnitRow key={unit.key} unit={unit} />)}
        </table>
      )}
    </section>
  );
}
