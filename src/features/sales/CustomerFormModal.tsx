import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { Field } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { useI18n } from '../../i18n/I18nProvider';
import { BD_DISTRICTS } from '../../lib/defaults';
import { useDistricts, useSaveCustomer } from '../../services/sales';
import type { Customer } from '../../types/sales';
import { customerSchema, type CustomerFormValues } from './schemas';

export function CustomerFormModal({ customer, onClose, onSaved }: { customer?: Customer; onClose: () => void; onSaved?: (c: Customer) => void }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const save = useSaveCustomer();
  const districts = useDistricts();
  const isEdit = !!customer;
  const schema = useMemo(() => customerSchema(t), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CustomerFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: customer?.name ?? '',
      phone: customer?.phone ?? '',
      email: customer?.email ?? '',
      address: customer?.address ?? '',
      district: customer?.district ?? '',
      notes: customer?.notes ?? '',
      status: customer?.status ?? 'active',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      const r = await save.mutateAsync({ id: customer?.id, body: { ...v, email: v.email || undefined } });
      toast.success(t(isEdit ? 'customers.updated' : 'customers.created'));
      onSaved?.(r.customer);
      onClose();
    } catch (e) {
      setServerError(te(e));
    }
  });

  const options = Array.from(new Set([...(districts.data?.districts ?? []), ...BD_DISTRICTS])).sort();
  const input = (id: keyof CustomerFormValues, label: string, extra: { type?: string; inputMode?: 'tel' | 'email'; list?: string; autoFocus?: boolean } = {}) => (
    <Field id={`cf-${id}`} label={label} error={errors[id]?.message}>
      <input id={`cf-${id}`} type={extra.type ?? 'text'} inputMode={extra.inputMode} list={extra.list} data-autofocus={extra.autoFocus ? '' : undefined}
        className="input" aria-invalid={!!errors[id]} aria-describedby={errors[id] ? `cf-${id}-error` : undefined} {...register(id)} />
    </Field>
  );

  return (
    <Modal title={t(isEdit ? 'customers.edit' : 'customers.add')} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {input('name', t('customers.f.name'), { autoFocus: true })}
        {input('phone', t('customers.f.phone'), { type: 'tel', inputMode: 'tel' })}
        {input('email', t('customers.f.email'), { type: 'email', inputMode: 'email' })}
        <Field id="cf-address" label={t('customers.f.address')} error={errors.address?.message}>
          <textarea id="cf-address" rows={2} className="input" {...register('address')} />
        </Field>
        {input('district', t('customers.f.district'), { list: 'cf-districts' })}
        <datalist id="cf-districts">{options.map((d) => <option key={d} value={d} />)}</datalist>
        <Field id="cf-notes" label={t('customers.f.notes')} error={errors.notes?.message}>
          <textarea id="cf-notes" rows={2} className="input" {...register('notes')} />
        </Field>
        {isEdit && (
          <Field id="cf-status" label={t('customers.f.status')}>
            <select id="cf-status" className="input" {...register('status')}>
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
