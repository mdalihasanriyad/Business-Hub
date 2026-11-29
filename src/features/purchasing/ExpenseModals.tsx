import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { Field } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { useI18n } from '../../i18n/I18nProvider';
import { todayIso } from '../../lib/format';
import { fromPoisha, toPoisha } from '../../lib/money';
import { useSaveCategory, useSaveExpense } from '../../services/purchasing';
import type { Expense, ExpenseCategory } from '../../types/purchasing';
import { PAY_METHODS } from '../../types/sales';
import { categorySchema, expenseSchema, type CategoryFormValues, type ExpenseFormValues } from './schemas';

export function ExpenseFormModal({ expense, categories, onClose }: { expense?: Expense; categories: ExpenseCategory[]; onClose: () => void }) {
  const { t, te, lang } = useI18n();
  const toast = useToast();
  const save = useSaveExpense();
  const isEdit = !!expense;
  const schema = useMemo(() => expenseSchema(t), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      categoryId: expense?.categoryId ?? '',
      amount: expense ? fromPoisha(expense.amount) : '',
      expenseDate: expense?.expenseDate ?? todayIso(),
      description: expense?.description ?? '',
      paymentMethod: expense?.paymentMethod ?? 'cash',
      reference: expense?.reference ?? '',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      await save.mutateAsync({ id: expense?.id, body: { ...v, amount: toPoisha(v.amount) } });
      toast.success(t(isEdit ? 'expenses.updated' : 'expenses.created'));
      onClose();
    } catch (e) {
      setServerError(te(e));
    }
  });

  return (
    <Modal title={t(isEdit ? 'expenses.edit' : 'expenses.add')} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field id="ex-category" label={t('expenses.f.category')} error={errors.categoryId?.message}>
          <select id="ex-category" data-autofocus className="input" aria-invalid={!!errors.categoryId} {...register('categoryId')}>
            <option value="">{t('common.select')}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{lang === 'bn' && c.nameBn ? c.nameBn : c.name}</option>)}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ex-amount" label={t('payment.amount')} error={errors.amount?.message}>
            <input id="ex-amount" inputMode="decimal" className="input" aria-invalid={!!errors.amount} {...register('amount')} />
          </Field>
          <Field id="ex-date" label={t('common.date')} error={errors.expenseDate?.message}>
            <input id="ex-date" type="date" className="input" {...register('expenseDate')} />
          </Field>
        </div>
        <Field id="ex-desc" label={t('expenses.f.description')} error={errors.description?.message}>
          <textarea id="ex-desc" rows={2} className="input" aria-invalid={!!errors.description} {...register('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ex-method" label={t('payment.method')}>
            <select id="ex-method" className="input" {...register('paymentMethod')}>{PAY_METHODS.map((m) => <option key={m} value={m}>{t(`pmethod.${m}`)}</option>)}</select>
          </Field>
          <Field id="ex-ref" label={t('payment.reference')} error={errors.reference?.message}>
            <input id="ex-ref" className="input" {...register('reference')} />
          </Field>
        </div>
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

export function CategoryModal({ category, onClose }: { category?: ExpenseCategory; onClose: () => void }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const save = useSaveCategory();
  const isEdit = !!category;
  const schema = useMemo(() => categorySchema(t), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: category?.name ?? '', nameBn: category?.nameBn ?? '', isActive: category?.isActive ?? true },
  });
  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      await save.mutateAsync({ id: category?.id, body: isEdit ? v : { name: v.name, nameBn: v.nameBn } });
      toast.success(t('expenses.categorySaved'));
      onClose();
    } catch (e) {
      setServerError(te(e));
    }
  });
  return (
    <Modal title={t(isEdit ? 'expenses.editCategory' : 'expenses.addCategory')} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field id="ec-name" label={t('expenses.f.categoryName')} error={errors.name?.message}>
          <input id="ec-name" data-autofocus className="input" aria-invalid={!!errors.name} {...register('name')} />
        </Field>
        <Field id="ec-namebn" label={t('expenses.f.categoryNameBn')} error={errors.nameBn?.message}>
          <input id="ec-namebn" className="input" {...register('nameBn')} />
        </Field>
        {isEdit && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-sky-600" {...register('isActive')} />
            {t('expenses.f.active')}
          </label>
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
