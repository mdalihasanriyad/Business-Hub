import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { Field } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../../i18n/I18nProvider';
import { todayIso, useFormat } from '../../lib/format';
import { fromPoisha, toPoisha } from '../../lib/money';
import { useRecordSupplierPayment } from '../../services/purchasing';
import type { Purchase } from '../../types/purchasing';
import { PAY_METHODS } from '../../types/sales';
import { supplierPaymentSchema, type SupplierPaymentFormValues } from './schemas';

/** Records a payment TO a supplier (optionally against one purchase) or, for admins, a refund FROM them. */
export function SupplierPaymentModal({ supplierId, fixedPurchase, openPurchases = [], onClose }: { supplierId: string; fixedPurchase?: Purchase; openPurchases?: Purchase[]; onClose: () => void }) {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const record = useRecordSupplierPayment();
  const schema = useMemo(() => supplierPaymentSchema(t), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SupplierPaymentFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: fixedPurchase && fixedPurchase.dueAmount > 0 ? fromPoisha(fixedPurchase.dueAmount) : '',
      method: 'cash',
      kind: 'payment',
      purchaseId: fixedPurchase?.id ?? '',
      reference: '',
      note: '',
      paidAt: todayIso(),
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    const body = {
      amount: toPoisha(v.amount),
      method: v.method,
      kind: user?.role === 'admin' ? v.kind : 'payment',
      reference: v.reference,
      note: v.note,
      paidAt: v.paidAt,
      ...(!fixedPurchase && v.purchaseId ? { purchaseId: v.purchaseId } : {}),
    };
    try {
      await record.mutateAsync({ supplierId, purchaseId: fixedPurchase?.id, body });
      toast.success(t('payment.saved'));
      onClose();
    } catch (e) {
      setServerError(te(e));
    }
  });

  return (
    <Modal title={t('suppliers.paymentTitle')} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {fixedPurchase ? (
          <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm">
            {fixedPurchase.purchaseNo} · {t('payment.outstanding')}: <strong>{f.money(fixedPurchase.dueAmount)}</strong>
          </p>
        ) : (
          <Field id="sp-purchase" label={t('suppliers.purchase')} hint={t('suppliers.purchaseHint')}>
            <select id="sp-purchase" className="input" {...register('purchaseId')}>
              <option value="">{t('payment.general')}</option>
              {openPurchases.map((p) => <option key={p.id} value={p.id}>{p.purchaseNo} — {f.money(p.dueAmount)}</option>)}
            </select>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="sp-amount" label={t('payment.amount')} error={errors.amount?.message}>
            <input id="sp-amount" data-autofocus inputMode="decimal" className="input" aria-invalid={!!errors.amount} {...register('amount')} />
          </Field>
          <Field id="sp-method" label={t('payment.method')}>
            <select id="sp-method" className="input" {...register('method')}>{PAY_METHODS.map((m) => <option key={m} value={m}>{t(`pmethod.${m}`)}</option>)}</select>
          </Field>
          {user?.role === 'admin' && (
            <Field id="sp-kind" label={t('payment.kind')}>
              <select id="sp-kind" className="input" {...register('kind')}>
                <option value="payment">{t('suppliers.kind.payment')}</option>
                <option value="refund">{t('suppliers.kind.refund')}</option>
              </select>
            </Field>
          )}
          <Field id="sp-date" label={t('payment.date')} error={errors.paidAt?.message}>
            <input id="sp-date" type="date" className="input" {...register('paidAt')} />
          </Field>
        </div>
        <Field id="sp-ref" label={t('payment.reference')} error={errors.reference?.message}>
          <input id="sp-ref" className="input" {...register('reference')} />
        </Field>
        <Field id="sp-note" label={t('inventory.f.note')} error={errors.note?.message}>
          <textarea id="sp-note" rows={2} className="input" {...register('note')} />
        </Field>
        {serverError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{serverError}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost border border-slate-200" onClick={onClose}>{t('common.cancel')}</button>
          <button type="submit" className="btn-primary" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t(isSubmitting ? 'common.saving' : 'common.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
