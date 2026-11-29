import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { Field } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { useI18n } from '../../i18n/I18nProvider';
import { useSaveSupplier } from '../../services/purchasing';
import type { Supplier } from '../../types/purchasing';
import { supplierSchema, type SupplierFormValues } from './schemas';

export function SupplierFormModal({ supplier, onClose, onSaved }: { supplier?: Supplier; onClose: () => void; onSaved?: (s: Supplier) => void }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const save = useSaveSupplier();
  const isEdit = !!supplier;
  const schema = useMemo(() => supplierSchema(t), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SupplierFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: supplier?.name ?? '',
      contactPerson: supplier?.contactPerson ?? '',
      phone: supplier?.phone ?? '',
      email: supplier?.email ?? '',
      address: supplier?.address ?? '',
      notes: supplier?.notes ?? '',
      status: supplier?.status ?? 'active',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      const r = await save.mutateAsync({ id: supplier?.id, body: { ...v, email: v.email || undefined } });
      toast.success(t(isEdit ? 'suppliers.updated' : 'suppliers.created'));
      onSaved?.(r.supplier);
      onClose();
    } catch (e) {
      setServerError(te(e));
    }
  });

  const input = (id: keyof SupplierFormValues, label: string, extra: { type?: string; inputMode?: 'tel' | 'email'; autoFocus?: boolean } = {}) => (
    <Field id={`sf-${id}`} label={label} error={errors[id]?.message}>
      <input id={`sf-${id}`} type={extra.type ?? 'text'} inputMode={extra.inputMode} data-autofocus={extra.autoFocus ? '' : undefined}
        className="input" aria-invalid={!!errors[id]} aria-describedby={errors[id] ? `sf-${id}-error` : undefined} {...register(id)} />
    </Field>
  );

  return (
    <Modal title={t(isEdit ? 'suppliers.edit' : 'suppliers.add')} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {input('name', t('suppliers.f.name'), { autoFocus: true })}
        {input('contactPerson', t('suppliers.f.contactPerson'))}
        {input('phone', t('suppliers.f.phone'), { type: 'tel', inputMode: 'tel' })}
        {input('email', t('customers.f.email'), { type: 'email', inputMode: 'email' })}
        <Field id="sf-address" label={t('customers.f.address')} error={errors.address?.message}>
          <textarea id="sf-address" rows={2} className="input" {...register('address')} />
        </Field>
        <Field id="sf-notes" label={t('customers.f.notes')} error={errors.notes?.message}>
          <textarea id="sf-notes" rows={2} className="input" {...register('notes')} />
        </Field>
        {isEdit && (
          <Field id="sf-status" label={t('customers.f.status')}>
            <select id="sf-status" className="input" {...register('status')}>
              <option value="active">{t('status.active')}</option>
              <option value="archived">{t('status.archived')}</option>
            </select>
          </Field>
        )}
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
