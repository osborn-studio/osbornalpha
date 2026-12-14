import { useTranslations } from 'next-intl';
import type { DueRow } from './view-model';

export function DueCalendar({ rows, overdue }: { rows: DueRow[]; overdue: boolean }) {
  const t = useTranslations('trackRecord');
  const columns = ['due', 'deadline', 'count', 'labels'];
  return (
    <section className="space-y-3 rounded-md border border-border bg-bg-elevated p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{t('due_h')}</h2>
      <p className="text-text-dim">{t(overdue ? 'due_pending' : 'due_sub')}</p>
      <table className="block w-full text-left sm:table">
        <caption className="sr-only">{t('due_h')}</caption>
        <thead className="hidden text-xs text-text-dim sm:table-header-group">
          <tr>{columns.map(key => <th scope="col" key={key} className="py-2 font-medium">{t(`due_cols.${key}`)}</th>)}</tr>
        </thead>
        <tbody className="block sm:table-row-group">
          {rows.map(row => {
            const labels = row.labels.map(label => {
              const [region, month] = label.split(' ');
              return `${t(region.toLowerCase())} ${month}`;
            });
            return (
              <tr key={row.settle_after + row.settle_by} className="grid grid-cols-2 gap-2 border-t border-border py-3 sm:table-row">
                {[row.settle_after, row.settle_by, row.count, labels.join(' · ')].map((value, i) => (
                  <td key={columns[i]} className={`sm:py-2 ${i === 3 ? 'col-span-2' : 'num'}`}>
                    <span className="block text-xs text-text-dim sm:hidden">{t(`due_cols.${columns[i]}`)}</span>{value}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
