import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, Pencil, Printer } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';
import { Badge, ExpiryBadge, ListSkeleton, PayStatusBadge, PurchaseStatusBadge } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { SupplierPaymentModal } from '../features/purchasing/SupplierPaymentModal';
import { useI18n } from '../i18n/I18nProvider';
import { ApiError } from '../lib/errors';
import { daysUntil, useFormat } from '../lib/format';
import { usePurchase, usePurchaseStatus } from '../services/purchasing';
import { NEXT_PURCHASE, type PurchaseStatus } from '../types/purchasing';
import { NotFoundPage } from './StatusPages';

function Row({ label, value, strong = false }: { label: string; value: ReactNode; strong?: boolean }) {
  return <div className={`flex items-center justify-between gap-4 ${strong ? 'border-t border-slate-100 pt-3 text-base font-bold' : 'text-brand-muted'}`}><span>{label}</span><span className={strong ? '' : 'font-medium text-brand-ink'}>{value}</span></div>;
}

export default function PurchaseDetailsPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const q = usePurchase(id);
  const status = usePurchaseStatus();
  const [pay, setPay] = useState(false);
  const [confirm, setConfirm] = useState<PurchaseStatus | null>(null);
  const [note, setNote] = useState('');

  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) return <NotFoundPage />;
    return <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  }
  const { purchase: p, supplier, payments } = q.data;
  const isAdmin = user?.role === 'admin';
  const closed = p.status === 'cancelled';
  // reversing a received purchase takes stock back out: admin only (the server enforces it too)
  const targets = NEXT_PURCHASE[p.status].filter((s) => isAdmin || !(p.status === 'received' && s === 'cancelled'));

  const run = async (to: PurchaseStatus, n?: string) => {
    try {
      await status.mutateAsync({ id: p.id, status: to, note: n || undefined });
      toast.success(t('purchases.statusChanged'));
      setConfirm(null);
      setNote('');
    } catch (e) {
      toast.error(te(e));
      setConfirm(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/purchases" className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('purchases.title')}</Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{p.purchaseNo}</h1>
            <p className="mt-1 text-sm text-brand-muted">{f.day(p.purchaseDate)}{p.invoiceNo && ` · ${t('purchases.f.invoiceNo')}: ${p.invoiceNo}`} · {p.createdByName}</p>
            <div className="mt-3 flex flex-wrap gap-2"><PurchaseStatusBadge status={p.status} /><PayStatusBadge status={p.paymentStatus} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/purchases/${p.id}/invoice`} className="btn-ghost border border-slate-200"><Printer className="size-4" aria-hidden />{t('purchases.printInvoice')}</Link>
            {!closed && <Link to={`/purchases/${p.id}/edit`} className="btn-ghost border border-slate-200"><Pencil className="size-4" aria-hidden />{t('common.edit')}</Link>}
          </div>
        </div>
        {targets.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {targets.map((s) => (
              <button key={s} type="button" disabled={status.isPending}
                className={s === 'received' ? 'btn-primary' : 'btn-ghost border border-red-200 text-red-700 hover:!bg-red-50'}
                onClick={() => (s === 'received' ? void run(s) : setConfirm(s))}>
                {t(`purchases.action.${s}`)}
              </button>
            ))}
          </div>
        )}
        {p.status === 'draft' && <p className="mt-3 text-xs text-brand-muted">{t('purchases.receiveHint')}</p>}
      </section>

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t('purchases.f.items')}</h2>
          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('inventory.f.product')}</th>
                  <th className="px-4 py-3 font-medium">{t('inventory.f.batchNumber')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.f.quantity')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('purchases.f.unitCost')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.f.lineTotal')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {p.items.map((i, idx) => (
                  <tr key={`${i.productId}-${idx}`}>
                    <td className="px-4 py-3"><Link to={`/products/${i.productId}`} className="font-medium hover:underline">{i.name}</Link><span className="block text-xs text-brand-muted">{i.sku}</span></td>
                    <td className="px-4 py-3">
                      {i.batchNumber === 'DEFAULT' ? <span className="text-brand-muted">—</span> : i.batchNumber}
                      {i.expiryDate && <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-brand-muted">{f.day(i.expiryDate)}<ExpiryBadge days={daysUntil(i.expiryDate)} /></span>}
                    </td>
                    <td className="px-4 py-3 text-right">{f.num(i.quantity)} {t(`unit.${i.unit as 'pcs'}`)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">{f.money(i.unitCost)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{f.money(i.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="pt-3 text-lg font-semibold">{t('orders.paymentsTitle')}</h2>
          {payments.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-brand-muted">{t('customers.noPayments')}</p> : (
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-white">
              {payments.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <span>{f.day(x.paidAt)} · {t(`pmethod.${x.method}`)}{x.kind === 'refund' && <span className="ml-2"><Badge tone="warn">{t('suppliers.kind.refund')}</Badge></span>}<span className="block text-xs text-brand-muted">{[x.reference, x.note].filter(Boolean).join(' · ')}</span></span>
                  <span className={`font-semibold ${x.kind === 'refund' ? 'text-emerald-700' : 'text-red-700'}`}>{x.kind === 'refund' ? '+' : '−'}{f.money(x.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-4">
          <section className="card space-y-2 p-5 text-sm">
            <Row label={t('orders.summary.subtotal')} value={f.money(p.subtotal)} />
            <Row label={t('purchases.f.discount')} value={`− ${f.money(p.discount)}`} />
            <Row label={t('purchases.f.shipping')} value={f.money(p.shippingCost)} />
            <Row strong label={t('orders.summary.total')} value={f.money(p.total)} />
            <Row label={t('orders.summary.paid')} value={f.money(p.paidAmount)} />
            <Row label={t('orders.summary.due')} value={<span className={p.dueAmount > 0 ? 'text-red-700' : ''}>{f.money(p.dueAmount)}</span>} />
            {!closed && <button type="button" className="btn-primary mt-3 w-full" onClick={() => setPay(true)}><Banknote className="size-4" aria-hidden />{t('suppliers.makePayment')}</button>}
          </section>
          <section className="card space-y-1 p-5 text-sm">
            <h2 className="font-semibold">{t('purchases.f.supplier')}</h2>
            <Link to={`/suppliers/${p.supplierId}`} className="font-medium text-sky-800 hover:underline">{p.supplier.name}</Link>
            <p className="text-brand-muted">{supplier?.contactPerson ? `${supplier.contactPerson} · ` : ''}{p.supplier.phone}</p>
            <p className="text-xs text-brand-muted">{t('orders.f.paymentMethod')}: {t(`pmethod.${p.paymentMethod}`)}</p>
            {p.updateCost && <p className="text-xs text-brand-muted">{t('purchases.f.updateCost')}</p>}
            {p.notes && <p className="whitespace-pre-line pt-2 text-brand-muted">{p.notes}</p>}
          </section>
          <section className="card p-5 text-sm">
            <h2 className="mb-3 font-semibold">{t('orders.history')}</h2>
            <ol className="space-y-3 border-l border-slate-200 pl-4">
              {[...p.statusHistory].reverse().map((h, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[1.35rem] top-1.5 size-2 rounded-full bg-brand" aria-hidden />
                  <PurchaseStatusBadge status={h.status} />
                  <p className="mt-1 text-xs text-brand-muted">{f.dateTime(h.at)} · {h.byName}</p>
                  {h.note && <p className="text-xs">{h.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      {pay && <SupplierPaymentModal supplierId={p.supplierId} fixedPurchase={p} onClose={() => setPay(false)} />}
      {confirm && (
        <Modal title={t('purchases.cancelTitle')} onClose={() => setConfirm(null)}>
          <p className="text-sm">{t(p.status === 'received' ? 'purchases.cancelReceivedConfirm' : 'purchases.cancelConfirm', { no: p.purchaseNo })}</p>
          <label className="mt-4 block text-sm font-medium">{t('orders.reasonOptional')}
            <textarea rows={2} className="input mt-1" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setConfirm(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn-primary !bg-red-600 !text-white hover:!bg-red-700" disabled={status.isPending} onClick={() => void run(confirm, note)}>{t('purchases.action.cancelled')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
