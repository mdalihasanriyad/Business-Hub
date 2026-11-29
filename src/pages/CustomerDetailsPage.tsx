import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, Pencil, Plus } from 'lucide-react';
import { DueAmount, EmptyState, ListSkeleton, OrderStatusBadge, PayStatusBadge, Badge } from '../components/ui';
import { CustomerFormModal } from '../features/sales/CustomerFormModal';
import { PaymentModal } from '../features/sales/PaymentModal';
import { useI18n } from '../i18n/I18nProvider';
import { ApiError } from '../lib/errors';
import { useFormat } from '../lib/format';
import { useCustomer } from '../services/sales';
import { NotFoundPage } from './StatusPages';

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-brand-muted">{label}</p>
      <p className="mt-1 text-lg font-bold">{children}</p>
    </div>
  );
}

export default function CustomerDetailsPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const f = useFormat();
  const q = useCustomer(id);
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);

  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) return <NotFoundPage />;
    return <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  }
  const { customer: c, orders, orderCount, payments } = q.data;
  const openOrders = orders.filter((o) => o.dueAmount > 0 && o.status !== 'cancelled' && o.status !== 'returned');

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/customers" className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('customers.title')}</Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">{c.name}</h1>
            <p className="mt-1 text-sm text-brand-muted">{c.phone}{c.email && ` · ${c.email}`}</p>
            {c.status === 'archived' && <div className="mt-2"><Badge>{t('status.archived')}</Badge></div>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/orders/new?customerId=${c.id}`} className="btn-primary"><Plus className="size-4" aria-hidden />{t('customers.newOrder')}</Link>
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setPay(true)}><Banknote className="size-4" aria-hidden />{t('payment.record')}</button>
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</button>
          </div>
        </div>
        {(c.address || c.district) && <p className="mt-4 text-sm">{[c.address, c.district].filter(Boolean).join(', ')}</p>}
        {c.notes && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{c.notes}</p>}
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label={t('customers.due')}><DueAmount poisha={c.dueAmount} /></Stat>
        <Stat label={t('customers.totalPurchase')}>{f.money(c.totalPurchase)}</Stat>
        <Stat label={t('customers.orderCount')}>{f.num(orderCount)}</Stat>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t('customers.orders')}</h2>
          {orderCount > orders.length && <Link to={`/orders?customerId=${c.id}`} className="text-sm font-medium text-sky-800 hover:underline">{t('customers.viewAllOrders')}</Link>}
        </div>
        {orders.length === 0 ? <EmptyState text={t('customers.noOrders')} /> : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('orders.orderNo')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.date')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.status')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.payment')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.total')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3"><Link to={`/orders/${o.id}`} className="font-medium text-sky-800 hover:underline">{o.orderNo}</Link></td>
                    <td className="whitespace-nowrap px-4 py-3">{f.day(o.orderDate)}</td>
                    <td className="px-4 py-3"><OrderStatusBadge status={o.status} /></td>
                    <td className="px-4 py-3"><PayStatusBadge status={o.paymentStatus} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{f.money(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('customers.payments')}</h2>
        {payments.length === 0 ? <EmptyState text={t('customers.noPayments')} /> : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('common.date')}</th>
                  <th className="px-4 py-3 font-medium">{t('payment.method')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.orderNo')}</th>
                  <th className="px-4 py-3 font-medium">{t('payment.reference')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('payment.amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => {
                  const o = orders.find((x) => x.id === p.orderId);
                  return (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap px-4 py-3">{f.day(p.receivedAt)}</td>
                      <td className="px-4 py-3">{t(`pmethod.${p.method}`)}{p.kind === 'refund' && <span className="ml-2"><Badge tone="bad">{t('payment.kind.refund')}</Badge></span>}</td>
                      <td className="px-4 py-3">{p.orderId ? <Link to={`/orders/${p.orderId}`} className="text-sky-800 hover:underline">{o?.orderNo ?? t('common.details')}</Link> : <span className="text-brand-muted">{t('payment.general')}</span>}</td>
                      <td className="px-4 py-3 text-xs text-brand-muted">{[p.reference, p.note].filter(Boolean).join(' · ')}</td>
                      <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold ${p.kind === 'refund' ? 'text-red-700' : 'text-emerald-700'}`}>{p.kind === 'refund' ? '−' : '+'}{f.money(p.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {edit && <CustomerFormModal customer={c} onClose={() => setEdit(false)} />}
      {pay && <PaymentModal customerId={c.id} openOrders={openOrders} onClose={() => setPay(false)} />}
    </div>
  );
}
