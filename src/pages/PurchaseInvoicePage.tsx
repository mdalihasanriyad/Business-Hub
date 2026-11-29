import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import { ListSkeleton } from '../components/ui';
import { useI18n } from '../i18n/I18nProvider';
import { ApiError } from '../lib/errors';
import { useFormat } from '../lib/format';
import { usePurchase } from '../services/purchasing';
import { useSettingsValue } from '../services/settings';
import { NotFoundPage } from './StatusPages';

/** Printable purchase invoice / goods-received record. The app chrome is hidden by print: variants in AppLayout. */
export default function PurchaseInvoicePage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const f = useFormat();
  const q = usePurchase(id);
  const { business } = useSettingsValue();
  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) return q.error instanceof ApiError && q.error.status === 404 ? <NotFoundPage /> : <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  const { purchase: p, supplier } = q.data;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <Link to={`/purchases/${p.id}`} className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{p.purchaseNo}</Link>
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
            <p className="text-xl font-bold uppercase tracking-wide">{t('purchases.invoiceTitle')}</p>
            <p className="mt-1 font-semibold">{p.purchaseNo}</p>
            <p className="text-slate-600">{t('common.date')}: {f.day(p.purchaseDate)}</p>
            {p.invoiceNo && <p className="text-slate-600">{t('purchases.f.invoiceNo')}: {p.invoiceNo}</p>}
          </div>
        </header>

        <section className="py-6 text-sm">
          <p className="text-xs font-semibold uppercase text-slate-500">{t('purchases.f.supplier')}</p>
          <p className="mt-1 font-semibold">{p.supplier.name}</p>
          {supplier?.contactPerson && <p>{supplier.contactPerson}</p>}
          <p>{p.supplier.phone}</p>
          {supplier?.address && <p className="whitespace-pre-line">{supplier.address}</p>}
        </section>

        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-y border-slate-200 text-xs uppercase text-slate-500">
              <th className="py-2 pr-2 font-semibold">{t('invoice.item')}</th>
              <th className="px-2 py-2 font-semibold">{t('inventory.f.batchNumber')}</th>
              <th className="px-2 py-2 text-right font-semibold">{t('invoice.qty')}</th>
              <th className="px-2 py-2 text-right font-semibold">{t('purchases.f.unitCost')}</th>
              <th className="py-2 pl-2 text-right font-semibold">{t('invoice.amount')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {p.items.map((i, idx) => (
              <tr key={`${i.productId}-${idx}`}>
                <td className="py-2.5 pr-2">{i.name}<span className="block text-xs text-slate-500">{i.sku}</span></td>
                <td className="px-2 py-2.5">{i.batchNumber === 'DEFAULT' ? '—' : i.batchNumber}{i.expiryDate && <span className="block text-xs text-slate-500">{f.day(i.expiryDate)}</span>}</td>
                <td className="px-2 py-2.5 text-right">{f.num(i.quantity)}</td>
                <td className="px-2 py-2.5 text-right">{f.money(i.unitCost)}</td>
                <td className="py-2.5 pl-2 text-right font-medium">{f.money(i.lineTotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-6 w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><dt>{t('orders.summary.subtotal')}</dt><dd>{f.money(p.subtotal)}</dd></div>
          {p.discount > 0 && <div className="flex justify-between"><dt>{t('purchases.f.discount')}</dt><dd>− {f.money(p.discount)}</dd></div>}
          {p.shippingCost > 0 && <div className="flex justify-between"><dt>{t('purchases.f.shipping')}</dt><dd>{f.money(p.shippingCost)}</dd></div>}
          <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold"><dt>{t('orders.summary.total')}</dt><dd>{f.money(p.total)}</dd></div>
          <div className="flex justify-between"><dt>{t('orders.summary.paid')}</dt><dd>{f.money(p.paidAmount)}</dd></div>
          <div className="flex justify-between font-semibold"><dt>{t('orders.summary.due')}</dt><dd>{f.money(p.dueAmount)}</dd></div>
        </dl>
        {p.notes && <p className="mt-6 whitespace-pre-line border-t border-slate-100 pt-4 text-sm text-slate-600">{p.notes}</p>}
      </article>
    </div>
  );
}
