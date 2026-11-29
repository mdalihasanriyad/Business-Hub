import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, Pencil, Printer } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { Badge, ListSkeleton, OrderStatusBadge, PayStatusBadge } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { PaymentModal } from '../features/sales/PaymentModal';
import { useI18n } from '../i18n/I18nProvider';
import { ApiError } from '../lib/errors';
import { useFormat } from '../lib/format';
import { useOrder, useOrderStatus } from '../services/sales';
import { NEXT_STATUS, type OrderStatus } from '../types/sales';
import { NotFoundPage } from './StatusPages';

function Row({ label, value, strong = false }: { label: string; value: ReactNode; strong?: boolean }) {
  return <div className={`flex items-center justify-between gap-4 ${strong ? 'border-t border-slate-100 pt-3 text-base font-bold' : 'text-brand-muted'}`}><span>{label}</span><span className={strong ? '' : 'font-medium text-brand-ink'}>{value}</span></div>;
}

export default function OrderDetailsPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const q = useOrder(id);
  const status = useOrderStatus();
  const [pay, setPay] = useState(false);
  const [confirm, setConfirm] = useState<OrderStatus | null>(null);
  const [note, setNote] = useState('');

  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) return <NotFoundPage />;
    return <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  }
  const { order: o, payments } = q.data;
  const isAdmin = user?.role === 'admin';
  const closed = o.status === 'cancelled' || o.status === 'returned';
  const targets = NEXT_STATUS[o.status].filter((s) => isAdmin || (s !== 'returned' && !(s === 'cancelled' && o.status !== 'pending')));

  const run = async (to: OrderStatus, n?: string) => {
    try {
      await status.mutateAsync({ id: o.id, status: to, note: n || undefined });
      toast.success(t('orders.statusChanged'));
      setConfirm(null);
      setNote('');
    } catch (e) {
      toast.error(te(e));
      setConfirm(null);
    }
  };
  const destructive = (s: OrderStatus) => s === 'cancelled' || s === 'returned';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/orders" className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('orders.title')}</Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{o.orderNo}</h1>
            <p className="mt-1 text-sm text-brand-muted">{f.day(o.orderDate)} · {t(`osource.${o.source}`)} · {o.createdByName}</p>
            <div className="mt-3 flex flex-wrap gap-2"><OrderStatusBadge status={o.status} /><PayStatusBadge status={o.paymentStatus} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/orders/${o.id}/invoice`} className="btn-ghost border border-slate-200"><Printer className="size-4" aria-hidden />{t('orders.printInvoice')}</Link>
            {!closed && <Link to={`/orders/${o.id}/edit`} className="btn-ghost border border-slate-200"><Pencil className="size-4" aria-hidden />{t('common.edit')}</Link>}
          </div>
        </div>
        {targets.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {targets.map((s) => (
              <button key={s} type="button" disabled={status.isPending}
                className={s === 'confirmed' ? 'btn-primary' : destructive(s) ? 'btn-ghost border border-red-200 text-red-700 hover:!bg-red-50' : 'btn-ghost border border-slate-200'}
                onClick={() => (destructive(s) ? setConfirm(s) : void run(s))}>
                {t(`orders.action.${s}`)}
              </button>
            ))}
          </div>
        )}
        {o.status === 'pending' && <p className="mt-3 text-xs text-brand-muted">{t('orders.confirmHint')}</p>}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t('orders.f.items')}</h2>
          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('inventory.f.product')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.f.quantity')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.f.unitPrice')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.f.unitDiscount')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.f.lineTotal')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {o.items.map((i) => (
                  <tr key={i.productId}>
                    <td className="px-4 py-3"><Link to={`/products/${i.productId}`} className="font-medium hover:underline">{i.name}</Link><span className="block text-xs text-brand-muted">{i.sku}</span></td>
                    <td className="px-4 py-3 text-right">{f.num(i.quantity)} {t(`unit.${i.unit as 'pcs'}`)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{f.money(i.unitPrice)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{i.unitDiscount > 0 ? f.money(i.unitDiscount) : '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{f.money(i.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="pt-3 text-lg font-semibold">{t('orders.paymentsTitle')}</h2>
          {payments.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-brand-muted">{t('customers.noPayments')}</p> : (
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-white">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span>{f.day(p.receivedAt)} · {t(`pmethod.${p.method}`)}{p.kind === 'refund' && <span className="ml-2"><Badge tone="bad">{t('payment.kind.refund')}</Badge></span>}<span className="block text-xs text-brand-muted">{[p.reference, p.note].filter(Boolean).join(' · ')}</span></span>
                  <span className={`font-semibold ${p.kind === 'refund' ? 'text-red-700' : 'text-emerald-700'}`}>{p.kind === 'refund' ? '−' : '+'}{f.money(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-4">
          <section className="card space-y-2 p-5 text-sm">
            <Row label={t('orders.summary.subtotal')} value={f.money(o.subtotal)} />
            <Row label={t('orders.summary.itemDiscount')} value={`− ${f.money(o.itemDiscount)}`} />
            <Row label={t('orders.summary.orderDiscount')} value={`− ${f.money(o.orderDiscount)}`} />
            <Row label={`${t('orders.summary.delivery')} (${t(`area.${o.deliveryArea}`)})`} value={f.money(o.deliveryCharge)} />
            <Row strong label={t('orders.summary.total')} value={f.money(o.total)} />
            <Row label={t('orders.summary.paid')} value={f.money(o.paidAmount)} />
            <Row label={t('orders.summary.due')} value={<span className={o.dueAmount > 0 ? 'text-red-700' : ''}>{f.money(o.dueAmount)}</span>} />
            {!closed && (
              <button type="button" className="btn-primary mt-3 w-full" onClick={() => setPay(true)}><Banknote className="size-4" aria-hidden />{t('payment.record')}</button>
            )}
          </section>
          <section className="card space-y-1 p-5 text-sm">
            <h2 className="font-semibold">{t('orders.f.customer')}</h2>
            <Link to={`/customers/${o.customerId}`} className="font-medium text-sky-800 hover:underline">{o.customer.name}</Link>
            <p className="text-brand-muted">{o.customer.phone}</p>
            <p className="whitespace-pre-line pt-2">{o.deliveryAddress}</p>
            <p className="text-xs text-brand-muted">{t('orders.f.paymentMethod')}: {t(`pmethod.${o.paymentMethod}`)}</p>
            {o.notes && <p className="whitespace-pre-line pt-2 text-brand-muted">{o.notes}</p>}
          </section>
          <section className="card p-5 text-sm">
            <h2 className="mb-3 font-semibold">{t('orders.history')}</h2>
            <ol className="space-y-3 border-l border-slate-200 pl-4">
              {[...o.statusHistory].reverse().map((h, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[1.35rem] top-1.5 size-2 rounded-full bg-brand" aria-hidden />
                  <OrderStatusBadge status={h.status} />
                  <p className="mt-1 text-xs text-brand-muted">{f.dateTime(h.at)} · {h.byName}</p>
                  {h.note && <p className="text-xs">{h.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      {pay && <PaymentModal customerId={o.customerId} fixedOrder={o} onClose={() => setPay(false)} />}
      {confirm && (
        <Modal title={t(confirm === 'cancelled' ? 'orders.cancelTitle' : 'orders.returnTitle')} onClose={() => setConfirm(null)}>
          <p className="text-sm">{t(confirm === 'cancelled' ? 'orders.cancelConfirm' : 'orders.returnConfirm', { orderNo: o.orderNo })}</p>
          <label className="mt-4 block text-sm font-medium">{t('orders.reasonOptional')}
            <textarea rows={2} className="input mt-1" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setConfirm(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn-primary !bg-red-600 !text-white hover:!bg-red-700" disabled={status.isPending} onClick={() => void run(confirm, note)}>{t(`orders.action.${confirm}`)}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
