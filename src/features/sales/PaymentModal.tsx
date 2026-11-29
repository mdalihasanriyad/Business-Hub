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
import { useRecordPayment } from '../../services/sales';
import { PAY_METHODS, type Order } from '../../types/sales';
import { paymentSchema, type PaymentFormValues } from './schemas';

/** Records a customer payment (optionally against one order) or, for admins, a refund. */
export function PaymentModal({ customerId, fixedOrder, openOrders = [], onClose }: { customerId: string; fixedOrder?: Order; openOrders?: Order[]; onClose: () => void }) {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const record = useRecordPayment();
  const schema = useMemo(() => paymentSchema(t), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PaymentFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: fixedOrder && fixedOrder.dueAmount > 0 ? fromPoisha(fixedOrder.dueAmount) : '',
      method: 'cash',
      kind: 'payment',
      orderId: fixedOrder?.id ?? '',
      reference: '',
      note: '',
      receivedAt: todayIso(),
    },
  });
  const orderId = fixedOrder?.id ?? watch('orderId');
  const target = fixedOrder ?? openOrders.find((o) => o.id === orderId);

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    const body = {
      amount: toPoisha(v.amount),
      method: v.method,
      kind: user?.role === 'admin' ? v.kind : 'payment',
      reference: v.reference,
      note: v.note,
      receivedAt: v.receivedAt,
      ...(!fixedOrder && v.orderId ? { orderId: v.orderId } : {}),
    };
    try {
      await record.mutateAsync({ customerId, orderId: fixedOrder?.id, body });
      toast.success(t('payment.saved'));
      onClose();
    } catch (e) {
      setServerError(te(e));
    }
  });

  return (
    <Modal title={t('payment.title')} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {fixedOrder ? (
          <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm">
            {fixedOrder.orderNo} · {t('payment.outstanding')}: <strong>{f.money(fixedOrder.dueAmount)}</strong>
          </p>
        ) : (
          <Field id="pm-order" label={t('payment.order')} hint={t('payment.orderHint')}>
            <select id="pm-order" className="input" {...register('orderId')}>
              <option value="">{t('payment.general')}</option>
              {openOrders.map((o) => (
                <option key={o.id} value={o.id}>{o.orderNo} — {f.money(o.dueAmount)}</option>
              ))}
            </select>
            {target && <span className="sr-only">{target.orderNo}</span>}
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="pm-amount" label={t('payment.amount')} error={errors.amount?.message}>
            <input id="pm-amount" data-autofocus inputMode="decimal" className="input" aria-invalid={!!errors.amount} {...register('amount')} />
          </Field>
          <Field id="pm-method" label={t('payment.method')}>
            <select id="pm-method" className="input" {...register('method')}>
              {PAY_METHODS.map((m) => <option key={m} value={m}>{t(`pmethod.${m}`)}</option>)}
            </select>
          </Field>
          {user?.role === 'admin' && (
            <Field id="pm-kind" label={t('payment.kind')}>
              <select id="pm-kind" className="input" {...register('kind')}>
                <option value="payment">{t('payment.kind.payment')}</option>
                <option value="refund">{t('payment.kind.refund')}</option>
              </select>
            </Field>
          )}
          <Field id="pm-date" label={t('payment.date')} error={errors.receivedAt?.message}>
            <input id="pm-date" type="date" className="input" {...register('receivedAt')} />
          </Field>
        </div>
        <Field id="pm-ref" label={t('payment.reference')} error={errors.reference?.message}>
          <input id="pm-ref" className="input" {...register('reference')} />
        </Field>
        <Field id="pm-note" label={t('inventory.f.note')} error={errors.note?.message}>
          <textarea id="pm-note" rows={2} className="input" {...register('note')} />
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
