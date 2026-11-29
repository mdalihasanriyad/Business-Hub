import { useMemo, useState, type ChangeEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Loader2, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { Field } from '../components/Field';
import { useToast } from '../components/Toast';
import { ListSkeleton } from '../components/ui';
import { ProductSearch } from '../features/catalog/ProductSearch';
import { CustomerPicker } from '../features/sales/CustomerPicker';
import { orderSchema, type OrderFormValues } from '../features/sales/schemas';
import { useI18n, type TFn } from '../i18n/I18nProvider';
import { areaForDistrict } from '../lib/defaults';
import { todayIso, useFormat } from '../lib/format';
import { fromPoisha, toPoisha } from '../lib/money';
import { useCustomer, useOrder, useSaveOrder } from '../services/sales';
import { useSettings, useSettingsValue } from '../services/settings';
import type { Product } from '../types/catalog';
import { ORDER_METHODS, PAY_METHODS, SOURCES, type Customer, type DeliveryArea, type Order } from '../types/sales';
import { NotFoundPage } from './StatusPages';

const money = (s: string) => (/^\d{1,9}(\.\d{1,2})?$/.test(s.trim()) ? toPoisha(s) : 0);
const qtyOf = (s: string) => (/^\d{1,5}$/.test(s.trim()) ? Number(s) : 0);

export default function OrderFormPage() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const order = useOrder(id);
  const presetId = sp.get('customerId') ?? undefined;
  const preset = useCustomer(id ? undefined : presetId);
  const settings = useSettings();

  if (settings.isPending) return <ListSkeleton rows={4} />; // delivery defaults must be known before the form mounts
  if (id) {
    if (order.isPending) return <ListSkeleton rows={4} />;
    if (order.isError) return <NotFoundPage />;
    const o = order.data.order;
    if (o.status === 'cancelled' || o.status === 'returned') return <NotFoundPage />;
    return o.status === 'pending' ? <OrderForm key={o.id} initial={o} /> : <LightEditForm key={o.id} order={o} />;
  }
  if (presetId && preset.isPending) return <ListSkeleton rows={4} />;
  return <OrderForm preset={preset.data?.customer ?? null} />;
}

function OrderForm({ initial, preset }: { initial?: Order; preset?: Customer | null }) {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const navigate = useNavigate();
  const save = useSaveOrder();
  const { delivery: deliverySettings } = useSettingsValue();
  const chargeFor = (a: DeliveryArea) => fromPoisha(a === 'inside_dhaka' ? deliverySettings.insideDhaka : deliverySettings.outsideDhaka);
  const isEdit = !!initial;
  const schema = useMemo(() => orderSchema(t), [t]);
  const [customer, setCustomer] = useState<Customer | null>(preset ?? null);
  const [serverError, setServerError] = useState<string | null>(null);
  const presetArea: DeliveryArea = preset?.district ? areaForDistrict(preset.district) : 'inside_dhaka';

  const { register, handleSubmit, control, watch, setValue, getValues, formState: { errors, isSubmitting } } = useForm<OrderFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial
      ? {
          items: initial.items.map((i) => ({ productId: i.productId, name: i.name, sku: i.sku, unit: i.unit, stock: -1, quantity: String(i.quantity), unitPrice: fromPoisha(i.unitPrice), unitDiscount: fromPoisha(i.unitDiscount) })),
          orderDiscount: fromPoisha(initial.orderDiscount),
          deliveryArea: initial.deliveryArea,
          deliveryCharge: fromPoisha(initial.deliveryCharge),
          paymentMethod: initial.paymentMethod,
          source: initial.source,
          deliveryAddress: initial.deliveryAddress,
          notes: initial.notes,
          orderDate: initial.orderDate,
          advancePayment: '0',
          advanceMethod: 'cash',
          confirmNow: false,
        }
      : {
          items: [],
          orderDiscount: '0',
          deliveryArea: presetArea,
          deliveryCharge: chargeFor(presetArea),
          paymentMethod: 'cod',
          source: 'facebook',
          deliveryAddress: preset?.address ?? '',
          notes: '',
          orderDate: todayIso(),
          advancePayment: '0',
          advanceMethod: 'cash',
          confirmNow: false,
        },
  });
  const { fields, append, update, remove } = useFieldArray({ control, name: 'items' });
  const items = watch('items');
  const orderDiscount = money(watch('orderDiscount'));
  const deliveryAmount = money(watch('deliveryCharge'));
  const advance = money(watch('advancePayment'));
  const subtotal = items.reduce((s, i) => s + money(i.unitPrice) * qtyOf(i.quantity), 0);
  const itemDiscount = items.reduce((s, i) => s + money(i.unitDiscount) * qtyOf(i.quantity), 0);
  const total = subtotal - itemDiscount - orderDiscount + deliveryAmount;

  const addProduct = (p: Product) => {
    const idx = items.findIndex((i) => i.productId === p.id);
    if (idx >= 0) update(idx, { ...items[idx], quantity: String(qtyOf(items[idx].quantity) + 1) });
    else append({ productId: p.id, name: p.name, sku: p.sku, unit: p.unit, stock: p.stockQuantity, quantity: '1', unitPrice: fromPoisha(p.sellingPrice), unitDiscount: fromPoisha(p.discount) });
  };

  const pickCustomer = (c: Customer) => {
    setCustomer(c);
    if (!getValues('deliveryAddress')) setValue('deliveryAddress', c.address);
    if (c.district) {
      const area = areaForDistrict(c.district);
      setValue('deliveryArea', area);
      setValue('deliveryCharge', chargeFor(area));
    }
  };

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    if (!isEdit && !customer) return setServerError(t('orders.pickCustomer'));
    if (orderDiscount > subtotal - itemDiscount) return setServerError(t('errors.discount_too_high'));
    if (total < 0 || advance > total) return setServerError(t('errors.overpayment'));
    const body = {
      items: v.items.map((i) => ({ productId: i.productId, quantity: Number(i.quantity), unitPrice: toPoisha(i.unitPrice), unitDiscount: money(i.unitDiscount) })),
      orderDiscount: money(v.orderDiscount),
      deliveryArea: v.deliveryArea,
      deliveryCharge: toPoisha(v.deliveryCharge),
      paymentMethod: v.paymentMethod,
      source: v.source,
      deliveryAddress: v.deliveryAddress,
      notes: v.notes,
      orderDate: v.orderDate,
    };
    try {
      const r = await save.mutateAsync({
        id: initial?.id,
        body: isEdit ? body : { ...body, customerId: customer!.id, advancePayment: advance, advanceMethod: v.advanceMethod, confirmNow: v.confirmNow },
      });
      toast.success(t(isEdit ? 'orders.updated' : 'orders.created'));
      navigate(`/orders/${r.order.id}`, { replace: true });
    } catch (e) {
      setServerError(te(e));
    }
  });

  const itemErr = (i: number, k: 'quantity' | 'unitPrice' | 'unitDiscount') => errors.items?.[i]?.[k]?.message;
  const select = (id: keyof OrderFormValues, label: string, opts: { value: string; label: string }[], extra?: { onChange?: (e: ChangeEvent<HTMLSelectElement>) => void }) => (
    <Field id={`of-${id}`} label={label} error={errors[id]?.message as string | undefined}>
      <select id={`of-${id}`} className="input" {...register(id as 'source', extra)}>
        {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="mx-auto max-w-6xl space-y-5">
      <Link to={isEdit ? `/orders/${initial.id}` : '/orders'} className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('orders.title')}</Link>
      <h1 className="text-2xl font-bold">{isEdit ? `${t('orders.edit')} ${initial.orderNo}` : t('orders.add')}</h1>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          <section className="card space-y-3 p-5">
            <h2 className="text-sm font-semibold">{t('orders.f.customer')}</h2>
            {isEdit ? (
              <p className="text-sm">{initial.customer.name} · {initial.customer.phone}</p>
            ) : customer ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-sky-50 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{customer.name}</p>
                  <p className="text-xs text-brand-muted">{customer.phone}{customer.district && ` · ${customer.district}`}</p>
                </div>
                <button type="button" className="btn-ghost !py-1.5" onClick={() => setCustomer(null)}>{t('inventory.change')}</button>
              </div>
            ) : (
              <CustomerPicker onPick={pickCustomer} />
            )}
          </section>

          <section className="card space-y-4 p-5">
            <h2 className="text-sm font-semibold">{t('orders.f.items')}</h2>
            <ProductSearch onPick={addProduct} />
            {errors.items?.message && <p role="alert" className="text-xs font-medium text-red-600">{errors.items.message}</p>}
            {fields.length === 0 ? <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-brand-muted">{t('orders.noItems')}</p> : (
              <ul className="space-y-3">
                {fields.map((field, i) => {
                  const it = items[i];
                  const lineTotal = it ? (money(it.unitPrice) - money(it.unitDiscount)) * qtyOf(it.quantity) : 0;
                  const over = it && it.stock >= 0 && qtyOf(it.quantity) > it.stock;
                  return (
                    <li key={field.id} className="rounded-xl border border-slate-100 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{field.name}</p>
                          <p className="text-xs text-brand-muted">{field.sku}{field.stock >= 0 && ` · ${t('orders.stockCount', { n: f.num(field.stock) })}`}</p>
                        </div>
                        <button type="button" className="btn-ghost !p-2 hover:!text-red-700" aria-label={`${t('orders.removeItem')}: ${field.name}`} onClick={() => remove(i)}><Trash2 className="size-4" aria-hidden /></button>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <Field id={`it-${i}-q`} label={t('orders.f.quantity')} error={itemErr(i, 'quantity')}>
                          <input id={`it-${i}-q`} inputMode="numeric" className="input" aria-invalid={!!itemErr(i, 'quantity')} {...register(`items.${i}.quantity`)} />
                        </Field>
                        <Field id={`it-${i}-p`} label={t('orders.f.unitPrice')} error={itemErr(i, 'unitPrice')}>
                          <input id={`it-${i}-p`} inputMode="decimal" className="input" aria-invalid={!!itemErr(i, 'unitPrice')} {...register(`items.${i}.unitPrice`)} />
                        </Field>
                        <Field id={`it-${i}-d`} label={t('orders.f.unitDiscount')} error={itemErr(i, 'unitDiscount')}>
                          <input id={`it-${i}-d`} inputMode="decimal" className="input" aria-invalid={!!itemErr(i, 'unitDiscount')} {...register(`items.${i}.unitDiscount`)} />
                        </Field>
                        <div>
                          <p className="text-sm font-medium">{t('orders.f.lineTotal')}</p>
                          <p className="mt-2.5 text-sm font-semibold">{f.money(lineTotal)}</p>
                        </div>
                      </div>
                      {over && <p className="mt-2 text-xs font-medium text-amber-700">{t('orders.stockWarning')}</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="card space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {select('source', t('orders.f.source'), SOURCES.map((s) => ({ value: s, label: t(`osource.${s}`) })))}
              <Field id="of-orderDate" label={t('orders.f.date')} error={errors.orderDate?.message}>
                <input id="of-orderDate" type="date" className="input" {...register('orderDate')} />
              </Field>
            </div>
            <Field id="of-deliveryAddress" label={t('orders.f.address')} error={errors.deliveryAddress?.message}>
              <textarea id="of-deliveryAddress" rows={2} className="input" aria-invalid={!!errors.deliveryAddress} {...register('deliveryAddress')} />
            </Field>
            <Field id="of-notes" label={t('orders.f.notes')} error={errors.notes?.message}>
              <textarea id="of-notes" rows={2} className="input" {...register('notes')} />
            </Field>
          </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
          <section className="card space-y-4 p-5">
            {select('deliveryArea', t('orders.f.deliveryArea'), (['inside_dhaka', 'outside_dhaka'] as const).map((a) => ({ value: a, label: t(`area.${a}`) })), {
              onChange: (e) => setValue('deliveryCharge', chargeFor(e.target.value as DeliveryArea)),
            })}
            <Field id="of-deliveryCharge" label={t('orders.f.deliveryCharge')} error={errors.deliveryCharge?.message}>
              <input id="of-deliveryCharge" inputMode="decimal" className="input" {...register('deliveryCharge')} />
            </Field>
            <Field id="of-orderDiscount" label={t('orders.f.orderDiscount')} error={errors.orderDiscount?.message}>
              <input id="of-orderDiscount" inputMode="decimal" className="input" {...register('orderDiscount')} />
            </Field>
            {select('paymentMethod', t('orders.f.paymentMethod'), ORDER_METHODS.map((m) => ({ value: m, label: t(`pmethod.${m}`) })))}
            {!isEdit && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field id="of-advancePayment" label={t('orders.f.advance')} error={errors.advancePayment?.message}>
                    <input id="of-advancePayment" inputMode="decimal" className="input" {...register('advancePayment')} />
                  </Field>
                  {select('advanceMethod', t('orders.f.advanceMethod'), PAY_METHODS.map((m) => ({ value: m, label: t(`pmethod.${m}`) })))}
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1 size-4 accent-sky-600" {...register('confirmNow')} />
                  <span>{t('orders.f.confirmNow')}<span className="block text-xs text-brand-muted">{t('orders.f.confirmNowHint')}</span></span>
                </label>
              </>
            )}
          </section>

          <section className="card space-y-2 p-5 text-sm" aria-live="polite">
            <Row label={t('orders.summary.subtotal')} value={f.money(subtotal)} />
            <Row label={t('orders.summary.itemDiscount')} value={`− ${f.money(itemDiscount)}`} />
            <Row label={t('orders.summary.orderDiscount')} value={`− ${f.money(orderDiscount)}`} />
            <Row label={t('orders.summary.delivery')} value={f.money(deliveryAmount)} />
            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-base font-bold"><span>{t('orders.summary.total')}</span><span>{f.money(total)}</span></div>
            {advance > 0 && <Row label={t('orders.summary.advance')} value={f.money(advance)} />}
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

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between text-brand-muted"><span>{label}</span><span className="font-medium text-brand-ink">{value}</span></div>;
}

const lightSchema = (t: TFn) =>
  z.object({
    deliveryAddress: z.string().trim().min(5, t('validation.addressShort')).max(500, t('validation.tooLong')),
    notes: z.string().trim().max(1000, t('validation.tooLong')),
    paymentMethod: z.enum(ORDER_METHODS),
  });
type LightValues = z.infer<ReturnType<typeof lightSchema>>;

/** After confirmation items and totals are frozen (stock and balances already moved); only these fields stay editable. */
function LightEditForm({ order }: { order: Order }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const navigate = useNavigate();
  const save = useSaveOrder();
  const schema = useMemo(() => lightSchema(t), [t]);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LightValues>({
    resolver: zodResolver(schema),
    defaultValues: { deliveryAddress: order.deliveryAddress, notes: order.notes, paymentMethod: order.paymentMethod },
  });
  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    try {
      await save.mutateAsync({ id: order.id, body: v });
      toast.success(t('orders.updated'));
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (e) {
      setServerError(te(e));
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="mx-auto max-w-xl space-y-5">
      <Link to={`/orders/${order.id}`} className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{order.orderNo}</Link>
      <h1 className="text-2xl font-bold">{t('orders.edit')} {order.orderNo}</h1>
      <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">{t('orders.lockedHint')}</p>
      <section className="card space-y-4 p-5">
        <Field id="le-address" label={t('orders.f.address')} error={errors.deliveryAddress?.message}>
          <textarea id="le-address" rows={3} className="input" {...register('deliveryAddress')} />
        </Field>
        <Field id="le-method" label={t('orders.f.paymentMethod')}>
          <select id="le-method" className="input" {...register('paymentMethod')}>{ORDER_METHODS.map((m) => <option key={m} value={m}>{t(`pmethod.${m}`)}</option>)}</select>
        </Field>
        <Field id="le-notes" label={t('orders.f.notes')} error={errors.notes?.message}>
          <textarea id="le-notes" rows={3} className="input" {...register('notes')} />
        </Field>
        {serverError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{serverError}</p>}
        <button type="submit" className="btn-primary" disabled={isSubmitting}>{isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}{t(isSubmitting ? 'common.saving' : 'common.save')}</button>
      </section>
    </form>
  );
}
