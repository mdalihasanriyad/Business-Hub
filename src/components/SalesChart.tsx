import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';

/** Dependency-free bar chart. Bars are decorative; the sr-only table carries the data for assistive tech. */
export function SalesChart({ data }: { data: { date: string; total: number; orders: number }[] }) {
  const { t } = useI18n();
  const f = useFormat();
  const max = Math.max(1, ...data.map((d) => d.total));
  const sum = data.reduce((s, d) => s + d.total, 0);
  const first = data[0];
  const last = data[data.length - 1];
  return (
    <figure>
      <div className="flex h-44 items-end gap-[3px]" role="img" aria-label={t('dashboard.chartLabel', { total: f.money(sum) })}>
        {data.map((d) => (
          <div key={d.date} className="flex h-full min-w-0 flex-1 items-end" title={`${f.shortDay(d.date)} — ${f.money(d.total)} (${f.num(d.orders)})`}>
            <div
              className={`w-full rounded-t ${d.total > 0 ? 'bg-gradient-to-t from-sky-400 to-sky-200' : 'bg-slate-100'}`}
              style={{ height: d.total > 0 ? `${Math.max(4, (d.total / max) * 100)}%` : '2px' }}
            />
          </div>
        ))}
      </div>
      {first && last && (
        <figcaption className="mt-2 flex justify-between text-xs text-brand-muted">
          <span>{f.shortDay(first.date)}</span>
          <span>{t('dashboard.chartPeak', { amount: f.money(max === 1 && sum === 0 ? 0 : max) })}</span>
          <span>{f.shortDay(last.date)}</span>
        </figcaption>
      )}
      <table className="sr-only">
        <thead><tr><th>{t('common.date')}</th><th>{t('dashboard.sales')}</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.date}><td>{f.shortDay(d.date)}</td><td>{f.money(d.total)}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
