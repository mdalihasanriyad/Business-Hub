import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Loader2, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { Field } from '../components/Field';
import { useToast } from '../components/Toast';
import { ListSkeleton } from '../components/ui';
import { ProductSearch } from '../features/catalog/ProductSearch';
import { SupplierPicker } from '../features/purchasing/SupplierPicker';
import { purchaseSchema, type PurchaseFormValues } from '../features/purchasing/schemas';
import { useI18n, type TFn } from '../i18n/I18nProvider';
import { daysUntil, todayIso, useFormat } from '../lib/format';
import { fromPoisha, toPoisha } from '../lib/money';
import { usePurchase, useSavePurchase, useSupplier } from '../services/purchasing';
import type { Product } from '../types/catalog';
import type { Purchase, Supplier } from '../types/purchasing';
import { PAY_METHODS } from '../types/sales';
import { NotFoundPage } from './StatusPages';

const money = (s: string) => (/^\d{1,9}(\.\d{1,2})?$/.test(s.trim()) ? toPoisha(s) : 0);
const qtyOf = (s: string) => (/^\d{1,7}$/.test(s.trim()) ? Number(s) : 0);

export default function PurchaseFormPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const purchase = usePurchase(id);
  const presetId = sp.get('supplierId') ?? undefined;
  const preset = useSupplier(id ? undefined : presetId);

  if (id) {
    if (purchase.isPending) return <ListSkeleton rows={4} />;
    if (purchase.isError) return <NotFoundPage />;
    const p = purchase.data.purchase;
    if (p.status === 'cancelled') return <NotFoundPage />;
    return p.status === 'draft' ? <PurchaseForm key={p.id} initial={p} /> : <LightEditForm key={p.id} purchase={p} />;
  }
  if (presetId && preset.isPending) return <ListSkeleton rows={4} />;
  return <PurchaseForm preset={preset.data?.supplier ?? null} />;
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between text-brand-muted"><span>{label}</span><span className="font-medium text-brand-ink">{value}</span></div>;
}

function PurchaseForm({ initial, preset }: { initial?: Purchase; preset?: Supplier | null }) {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const save = useSavePurchase();
  const isEdit = !!initial;
  const schema = useMemo(() => purchaseSchema(t), [t]);
  const [supplier, setSupplier] = useState<Supplier | null>(preset ?? null);
  const [serverError, setServerError] = useState<string | null>(null);

  const { register, handleSubmit, control, watch, formState: { errors, isSubmitting } } = useForm<PurchaseFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial
      ? {
          items: initial.items.map((i) => ({
            productId: i.productId, name: i.name, sku: i.sku, unit: i.unit, quantity: String(i.quantity), unitCost: fromPoisha(i.unitCost),
            batchNumber: i.batchNumber === 'DEFAULT' ? '' : i.batchNumber, expiryDate: i.expiryDate ?? '',
          })),
          invoiceNo: initial.invoiceNo,
          purchaseDate: initial.purchaseDate,
          discount: fromPoisha(initial.discount),
          shippingCost: fromPoisha(initial.shippingCost),
          paymentMethod: initial.paymentMethod,
          notes: initial.notes,
          updateCost: initial.updateCost,
          paidNow: '0',
          receiveNow: false,
        }
      : { items: [], invoiceNo: '', purchaseDate: todayIso(), discount: '0', shippingCost: '0', paymentMethod: 'cash', notes: '', updateCost: true, paidNow: '0', receiveNow: false },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const items = watch('items');
  const discount = money(watch('discount'));
  const shipping = money(watch('shippingCost'));
  const paidNow = money(watch('paidNow'));
  const subtotal = items.reduce((s, i) => s + money(i.unitCost) * qtyOf(i.quantity), 0);
  const total = subtotal - discount + shipping;

  const addProduct = (p: Product) =>
    append({ productId: p.id, name: p.name, sku: p.sku, unit: p.unit, quantity: '1', unitCost: fromPoisha(p.purchasePrice), batchNumber: '', expiryDate: '' });

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    if (!isEdit && !supplier) return setServerError(t('purchases.pickSupplier'));
    if (discount > subtotal) return setServerError(t('errors.discount_too_high'));
    if (total < 0 || paidNow > total) return setServerError(t('errors.overpayment'));
    const body = {
      invoiceNo: v.invoiceNo,
      purchaseDate: v.purchaseDate,
      items: v.items.map((i) => ({ productId: i.productId, quantity: Number(i.quantity), unitCost: toPoisha(i.unitCost), batchNumber: i.batchNumber || undefined, expiryDate: i.expiryDate || undefined })),
      discount,
      shippingCost: shipping,
      paymentMethod: v.paymentMethod,
      notes: v.notes,
      updateCost: v.updateCost,
    };
    try {
      const r = await save.mutateAsync({ id: initial?.id, body: isEdit ? body : { ...body, supplierId: supplier!.id, paidNow, receiveNow: v.receiveNow } });
      toast.success(t(isEdit ? 'purchases.updated' : 'purchases.created'));
      navigate(`/purchases/${r.purchase.id}`, { replace: true });
    } catch (e) {
      setServerError(te(e));
    }
  });

  const itemErr = (i: number, k: 'quantity' | 'unitCost' | 'batchNumber' | 'expiryDate') => errors.items?.[i]?.[k]?.message;

  return (
    <form onSubmit={onSubmit} noValidate className="mx-auto max-w-6xl space-y-5">
      <Link to={isEdit ? `/purchases/${initial.id}` : '/purchases'} className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('purchases.title')}</Link>
      <h1 className="text-2xl font-bold">{isEdit ? `${t('purchases.edit')} ${initial.purchaseNo}` : t('purchases.add')}</h1>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <section className="card space-y-3 p-5">
            <h2 className="text-sm font-semibold">{t('purchases.f.supplier')}</h2>
            {isEdit ? <p className="text-sm">{initial.supplier.name} · {initial.supplier.phone}</p> : supplier ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-sky-50 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{supplier.name}</p>
                  <p className="text-xs text-brand-muted">{supplier.phone}</p>
                </div>
                <button type="button" className="btn-ghost !py-1.5" onClick={() => setSupplier(null)}>{t('inventory.change')}</button>
              </div>
            ) : <SupplierPicker onPick={setSupplier} />}
          </section>

          <section className="card space-y-4 p-5">
            <h2 className="text-sm font-semibold">{t('purchases.f.items')}</h2>
            <ProductSearch onPick={addProduct} />
            {errors.items?.message && <p role="alert" className="text-xs font-medium text-red-600">{errors.items.message}</p>}
            {fields.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-brand-muted">{t('orders.noItems')}</p> : (
              <ul className="space-y-3">
                {fields.map((field, i) => {
                  const it = items[i];
                  const lineTotal = it ? money(it.unitCost) * qtyOf(it.quantity) : 0;
                  const past = it?.expiryDate && daysUntil(it.expiryDate) < 0;
                  return (
                    <li key={field.id} className="rounded-xl border border-slate-100 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{field.name}</p>
                          <p className="text-xs text-brand-muted">{field.sku}</p>
                        </div>
                        <button type="button" className="btn-ghost !p-2 hover:!text-red-700" aria-label={`${t('orders.removeItem')}: ${field.name}`} onClick={() => remove(i)}><Trash2 className="size-4" aria-hidden /></button>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                        <Field id={`pi-${i}-q`} label={t('orders.f.quantity')} error={itemErr(i, 'quantity')}>
                          <input id={`pi-${i}-q`} inputMode="numeric" className="input" aria-invalid={!!itemErr(i, 'quantity')} {...register(`items.${i}.quantity`)} />
                        </Field>
                        <Field id={`pi-${i}-c`} label={t('purchases.f.unitCost')} error={itemErr(i, 'unitCost')}>
                          <input id={`pi-${i}-c`} inputMode="decimal" className="input" aria-invalid={!!itemErr(i, 'unitCost')} {...register(`items.${i}.unitCost`)} />
                        </Field>
                        <Field id={`pi-${i}-b`} label={t('inventory.f.batchNumber')} error={itemErr(i, 'batchNumber')}>
                          <input id={`pi-${i}-b`} className="input" {...register(`items.${i}.batchNumber`)} />
                        </Field>
                        <Field id={`pi-${i}-e`} label={t('inventory.f.expiryDate')} error={itemErr(i, 'expiryDate')}>
                          <input id={`pi-${i}-e`} type="date" className="input" {...register(`items.${i}.expiryDate`)} />
                        </Field>
                        <div>
                          <p className="text-sm font-medium">{t('orders.f.lineTotal')}</p>
                          <p className="mt-2.5 text-sm font-semibold">{f.money(lineTotal)}</p>
                        </div>
                      </div>
                      {past && <p className="mt-2 text-xs font-medium text-amber-700">{t('purchases.expiryPast')}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="pf2-invoiceNo" label={t('purchases.f.invoiceNo')} error={errors.invoiceNo?.message}>
                <input id="pf2-invoiceNo" className="input" {...register('invoiceNo')} />
              </Field>
              <Field id="pf2-date" label={t('purchases.f.date')} error={errors.purchaseDate?.message}>
                <input id="pf2-date" type="date" className="input" {...register('purchaseDate')} />
              </Field>
            </div>
            <Field id="pf2-notes" label={t('orders.f.notes')} error={errors.notes?.message}>
              <textarea id="pf2-notes" rows={2} className="input" {...register('notes')} />
            </Field>
          </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
          <section className="card space-y-4 p-5">
            <Field id="pf2-discount" label={t('purchases.f.discount')} error={errors.discount?.message}>
              <input id="pf2-discount" inputMode="decimal" className="input" {...register('discount')} />
            </Field>
            <Field id="pf2-shipping" label={t('purchases.f.shipping')} error={errors.shippingCost?.message}>
              <input id="pf2-shipping" inputMode="decimal" className="input" {...register('shippingCost')} />
            </Field>
            <Field id="pf2-method" label={t('orders.f.paymentMethod')}>
              <select id="pf2-method" className="input" {...register('paymentMethod')}>{PAY_METHODS.map((m) => <option key={m} value={m}>{t(`pmethod.${m}`)}</option>)}</select>
            </Field>
            {!isEdit && (
              <Field id="pf2-paid" label={t('purchases.f.paidNow')} error={errors.paidNow?.message} hint={t('purchases.f.paidNowHint')}>
                <input id="pf2-paid" inputMode="decimal" className="input" {...register('paidNow')} />
              </Field>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 size-4 accent-sky-600" {...register('updateCost')} />
              <span>{t('purchases.f.updateCost')}<span className="block text-xs text-brand-muted">{t('purchases.f.updateCostHint')}</span></span>
            </label>
            {!isEdit && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1 size-4 accent-sky-600" {...register('receiveNow')} />
                <span>{t('purchases.f.receiveNow')}<span className="block text-xs text-brand-muted">{t('purchases.f.receiveNowHint')}</span></span>
              </label>
            )}
          </section>

          <section className="card space-y-2 p-5 text-sm" aria-live="polite">
            <Row label={t('orders.summary.subtotal')} value={f.money(subtotal)} />
            <Row label={t('purchases.f.discount')} value={`− ${f.money(discount)}`} />
            <Row label={t('purchases.f.shipping')} value={f.money(shipping)} />
            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-base font-bold"><span>{t('orders.summary.total')}</span><span>{f.money(total)}</span></div>
            {paidNow > 0 && <Row label={t('orders.summary.paid')} value={f.money(paidNow)} />}
          </section>

          {serverError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{serverError}</p>}
          <button type="submit" className="btn-primary w-full" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t(isSubmitting ? 'common.saving' : 'common.save')}
          </button>
        </aside>
      </div>
    </form>
  );
}

const lightSchema = (t: TFn) =>
  z.object({
    invoiceNo: z.string().trim().max(60, t('validation.tooLong')),
    notes: z.string().trim().max(1000, t('validation.tooLong')),
    paymentMethod: z.enum(PAY_METHODS),
  });
type LightValues = z.infer<ReturnType<typeof lightSchema>>;

/** After receipt the lines and totals are frozen (stock and the payable already moved). */
function LightEditForm({ purchase }: { purchase: Purchase }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const save = useSavePurchase();
  const schema = useMemo(() => lightSchema(t), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LightValues>({
    resolver: zodResolver(schema),
    defaultValues: { invoiceNo: purchase.invoiceNo, notes: purchase.notes, paymentMethod: purchase.paymentMethod },
  });
  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      await save.mutateAsync({ id: purchase.id, body: v });
      toast.success(t('purchases.updated'));
      navigate(`/purchases/${purchase.id}`, { replace: true });
    } catch (e) {
      setServerError(te(e));
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="mx-auto max-w-xl space-y-5">
      <Link to={`/purchases/${purchase.id}`} className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{purchase.purchaseNo}</Link>
      <h1 className="text-2xl font-bold">{t('purchases.edit')} {purchase.purchaseNo}</h1>
      <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">{t('purchases.lockedHint')}</p>
      <section className="card space-y-4 p-5">
        <Field id="le2-invoice" label={t('purchases.f.invoiceNo')} error={errors.invoiceNo?.message}><input id="le2-invoice" className="input" {...register('invoiceNo')} /></Field>
        <Field id="le2-method" label={t('orders.f.paymentMethod')}>
          <select id="le2-method" className="input" {...register('paymentMethod')}>{PAY_METHODS.map((m) => <option key={m} value={m}>{t(`pmethod.${m}`)}</option>)}</select>
        </Field>
        <Field id="le2-notes" label={t('orders.f.notes')} error={errors.notes?.message}><textarea id="le2-notes" rows={3} className="input" {...register('notes')} /></Field>
        {serverError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{serverError}</p>}
        <button type="submit" className="btn-primary" disabled={isSubmitting}>{isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}{t(isSubmitting ? 'common.saving' : 'common.save')}</button>
      </section>
    </form>
  );
}
