import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { ListSkeleton } from '../components/ui';
import { useI18n } from '../i18n/I18nProvider';
import { ApiError } from '../lib/errors';
import { useFormat } from '../lib/format';
import { useOrder } from '../services/sales';
import { useSettingsValue } from '../services/settings';
import { NotFoundPage } from './StatusPages';

/** Printable A4 invoice. The app chrome is hidden by print: variants in AppLayout. */
export default function InvoicePage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const f = useFormat();
  const q = useOrder(id);
  const { business } = useSettingsValue();
  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) return q.error instanceof ApiError && q.error.status === 404 ? <NotFoundPage /> : <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  const { order: o, customer } = q.data;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <Link to={`/orders/${o.id}`} className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{o.orderNo}</Link>
        <button type="button" className="btn-primary" onClick={() => window.print()}><Printer className="size-4" aria-hidden />{t('invoice.print')}</button>
      </div>

      <article className="rounded-2xl border border-slate-100 bg-white p-6 shadow-card sm:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h1 className="text-2xl font-bold">{business.name}</h1>
            {business.address && <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{business.address}</p>}
            {(business.phone || business.email) && <p className="text-sm text-slate-600">{[business.phone, business.email].filter(Boolean).join(' · ')}</p>}
          </div>
          <div className="text-right text-sm">
            <p className="text-xl font-bold uppercase tracking-wide">{t('invoice.title')}</p>
            <p className="mt-1 font-semibold">{o.orderNo}</p>
            <p className="text-slate-600">{t('common.date')}: {f.day(o.orderDate)}</p>
          </div>
        </header>

        <section className="grid gap-6 py-6 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">{t('invoice.billTo')}</p>
            <p className="mt-1 font-semibold">{o.customer.name}</p>
            <p>{o.customer.phone}</p>
            {customer?.email && <p>{customer.email}</p>}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">{t('orders.f.address')}</p>
            <p className="mt-1 whitespace-pre-line">{o.deliveryAddress}</p>
          </div>
        </section>

        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-y border-slate-200 text-xs uppercase text-slate-500">
              <th className="py-2 pr-2 font-semibold">{t('invoice.item')}</th>
              <th className="px-2 py-2 text-right font-semibold">{t('invoice.qty')}</th>
              <th className="px-2 py-2 text-right font-semibold">{t('invoice.price')}</th>
              <th className="px-2 py-2 text-right font-semibold">{t('invoice.discount')}</th>
              <th className="py-2 pl-2 text-right font-semibold">{t('invoice.amount')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {o.items.map((i) => (
              <tr key={i.productId}>
                <td className="py-2.5 pr-2">{i.name}<span className="block text-xs text-slate-500">{i.sku}</span></td>
                <td className="px-2 py-2.5 text-right">{f.num(i.quantity)}</td>
                <td className="px-2 py-2.5 text-right">{f.money(i.unitPrice)}</td>
                <td className="px-2 py-2.5 text-right">{i.unitDiscount > 0 ? f.money(i.unitDiscount) : '—'}</td>
                <td className="py-2.5 pl-2 text-right font-medium">{f.money(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-6 w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><dt>{t('orders.summary.subtotal')}</dt><dd>{f.money(o.subtotal)}</dd></div>
          {o.itemDiscount + o.orderDiscount > 0 && <div className="flex justify-between"><dt>{t('invoice.discount')}</dt><dd>− {f.money(o.itemDiscount + o.orderDiscount)}</dd></div>}
          <div className="flex justify-between"><dt>{t('orders.summary.delivery')}</dt><dd>{f.money(o.deliveryCharge)}</dd></div>
          <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold"><dt>{t('orders.summary.total')}</dt><dd>{f.money(o.total)}</dd></div>
          <div className="flex justify-between"><dt>{t('orders.summary.paid')}</dt><dd>{f.money(o.paidAmount)}</dd></div>
          <div className="flex justify-between font-semibold"><dt>{t('orders.summary.due')}</dt><dd>{f.money(o.dueAmount)}</dd></div>
        </dl>

        {o.notes && <p className="mt-6 whitespace-pre-line border-t border-slate-100 pt-4 text-sm text-slate-600">{o.notes}</p>}
        <p className="mt-10 text-center text-sm text-slate-500">{business.invoiceFooter || t('invoice.thanks')}</p>
      </article>
    </div>
  );
}
