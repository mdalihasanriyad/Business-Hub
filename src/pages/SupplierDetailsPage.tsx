import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, Pencil, Plus } from 'lucide-react';
import { Badge, EmptyState, ListSkeleton, PayableAmount, PayStatusBadge, PurchaseStatusBadge } from '../components/ui';
import { SupplierFormModal } from '../features/purchasing/SupplierFormModal';
import { SupplierPaymentModal } from '../features/purchasing/SupplierPaymentModal';
import { useI18n } from '../i18n/I18nProvider';
import { ApiError } from '../lib/errors';
import { useFormat } from '../lib/format';
import { useSupplier } from '../services/purchasing';
import { NotFoundPage } from './StatusPages';

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-brand-muted">{label}</p>
      <p className="mt-1 text-lg font-bold">{children}</p>
    </div>
  );
}

export default function SupplierDetailsPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const f = useFormat();
  const q = useSupplier(id);
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);

  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) return <NotFoundPage />;
    return <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  }
  const { supplier: s, purchases, purchaseCount, payments } = q.data;
  const openPurchases = purchases.filter((p) => p.dueAmount > 0 && p.status !== 'cancelled');

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/suppliers" className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('suppliers.title')}</Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">{s.name}</h1>
            <p className="mt-1 text-sm text-brand-muted">{[s.contactPerson, s.phone, s.email].filter(Boolean).join(' · ')}</p>
            {s.status === 'archived' && <div className="mt-2"><Badge>{t('status.archived')}</Badge></div>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/purchases/new?supplierId=${s.id}`} className="btn-primary"><Plus className="size-4" aria-hidden />{t('suppliers.newPurchase')}</Link>
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setPay(true)}><Banknote className="size-4" aria-hidden />{t('suppliers.makePayment')}</button>
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</button>
          </div>
        </div>
        {s.address && <p className="mt-4 whitespace-pre-line text-sm">{s.address}</p>}
        {s.notes && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{s.notes}</p>}
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={t('suppliers.payable')}><PayableAmount poisha={s.payableAmount} /></Stat>
        <Stat label={t('suppliers.totalPurchased')}>{f.money(s.totalPurchased)}</Stat>
        <Stat label={t('suppliers.purchaseCount')}>{f.num(purchaseCount)}</Stat>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t('suppliers.purchases')}</h2>
          {purchaseCount > purchases.length && <Link to={`/purchases?supplierId=${s.id}`} className="text-sm font-medium text-sky-800 hover:underline">{t('suppliers.viewAllPurchases')}</Link>}
        </div>
        {purchases.length === 0 ? <EmptyState text={t('suppliers.noPurchases')} /> : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('purchases.no')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.date')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.status')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.payment')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.total')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchases.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3"><Link to={`/purchases/${p.id}`} className="font-medium text-sky-800 hover:underline">{p.purchaseNo}</Link>{p.invoiceNo && <span className="block text-xs text-brand-muted">{p.invoiceNo}</span>}</td>
                    <td className="whitespace-nowrap px-4 py-3">{f.day(p.purchaseDate)}</td>
                    <td className="px-4 py-3"><PurchaseStatusBadge status={p.status} /></td>
                    <td className="px-4 py-3"><PayStatusBadge status={p.paymentStatus} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{f.money(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('suppliers.payments')}</h2>
        {payments.length === 0 ? <EmptyState text={t('customers.noPayments')} /> : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('common.date')}</th>
                  <th className="px-4 py-3 font-medium">{t('payment.method')}</th>
                  <th className="px-4 py-3 font-medium">{t('suppliers.purchase')}</th>
                  <th className="px-4 py-3 font-medium">{t('payment.reference')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('payment.amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => {
                  const pur = purchases.find((x) => x.id === p.purchaseId);
                  return (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap px-4 py-3">{f.day(p.paidAt)}</td>
                      <td className="px-4 py-3">{t(`pmethod.${p.method}`)}{p.kind === 'refund' && <span className="ml-2"><Badge tone="warn">{t('suppliers.kind.refund')}</Badge></span>}</td>
                      <td className="px-4 py-3">{p.purchaseId ? <Link to={`/purchases/${p.purchaseId}`} className="text-sky-800 hover:underline">{pur?.purchaseNo ?? t('common.details')}</Link> : <span className="text-brand-muted">{t('payment.general')}</span>}</td>
                      <td className="px-4 py-3 text-xs text-brand-muted">{[p.reference, p.note].filter(Boolean).join(' · ')}</td>
                      <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${p.kind === 'refund' ? 'text-emerald-700' : 'text-red-700'}`}>{p.kind === 'refund' ? '+' : '−'}{f.money(p.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {edit && <SupplierFormModal supplier={s} onClose={() => setEdit(false)} />}
      {pay && <SupplierPaymentModal supplierId={s.id} openPurchases={openPurchases} onClose={() => setPay(false)} />}
    </div>
  );
}
