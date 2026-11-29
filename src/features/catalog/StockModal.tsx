import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, Search } from 'lucide-react';
import { Field } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { ProductThumb } from '../../components/ui';
import { useAuth } from '../auth/AuthContext';
import { useDebounced } from '../../hooks/useDebounced';
import { useI18n } from '../../i18n/I18nProvider';
import { useFormat } from '../../lib/format';
import { toPoisha } from '../../lib/money';
import { useProduct, useProducts, useStockMutation } from '../../services/catalog';
import type { Product, StockKind } from '../../types/catalog';
import { stockSchema, type StockFormValues } from './schemas';

const REASONS: Record<'out' | 'adjust', string[]> = {
  out: ['damaged', 'expired', 'lost', 'internal_use', 'sample', 'other'],
  adjust: ['count_correction', 'damaged', 'expired', 'lost', 'found', 'other'],
};

function ProductPicker({ onPick }: { onPick: (p: Product) => void }) {
  const { t } = useI18n();
  const f = useFormat();
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 250);
  const res = useProducts({ q: dq, status: 'active', sort: 'name', dir: 'asc', page: 1, pageSize: 6 }, dq.length > 0);
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input data-autofocus className="input pl-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('inventory.searchProduct')} aria-label={t('inventory.f.product')} />
      </div>
      {dq && res.data && (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
          {res.data.items.length === 0 && <li className="px-3 py-3 text-sm text-brand-muted">{t('common.noResults')}</li>}
          {res.data.items.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-sky-50">
                <ProductThumb imageId={p.imageId} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block text-xs text-brand-muted">{p.sku}</span>
                </span>
                <span className="text-xs text-brand-muted">{f.num(p.stockQuantity)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function StockModal({ kind, productId, onClose }: { kind: StockKind; productId?: string; onClose: () => void }) {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const preset = useProduct(productId);
  const [picked, setPicked] = useState<Product | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const product = picked ?? preset.data?.product ?? null;
  const detail = useProduct(product?.id);
  const batches = detail.data?.batches ?? [];
  const mutation = useStockMutation(kind);
  const schema = useMemo(() => stockSchema(t, kind), [t, kind]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<StockFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { quantity: '', batchNumber: '', expiryDate: '', unitCost: '', batchId: '', reason: '', note: '', allowNegative: false },
  });

  const qtyRaw = watch('quantity');
  const allowNeg = watch('allowNegative');
  const n = /^-?\d{1,7}$/.test(qtyRaw.trim()) ? Number(qtyRaw) : 0;
  const delta = kind === 'out' ? -Math.abs(n) : n;
  const after = product ? product.stockQuantity + delta : null;
  const addsStock = kind === 'in' || (kind === 'adjust' && delta > 0);
  const removesStock = kind === 'out' || (kind === 'adjust' && delta < 0);
  const canNegative = user?.role === 'admin' && removesStock;
  const titleKey = kind === 'in' ? 'inventory.stockIn' : kind === 'out' ? 'inventory.stockOut' : 'inventory.adjust';

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    if (!product) return setServerError(t('inventory.pickProduct'));
    const qty = Number(v.quantity);
    const base = { productId: product.id, note: v.note || undefined };
    const negative = canNegative && v.allowNegative;
    const body =
      kind === 'in'
        ? { ...base, quantity: qty, batchNumber: v.batchNumber || undefined, expiryDate: v.expiryDate || undefined, unitCost: v.unitCost ? toPoisha(v.unitCost) : undefined }
        : kind === 'out'
          ? { ...base, quantity: qty, reason: v.reason, batchId: v.batchId || undefined, allowNegative: negative }
          : {
              ...base,
              quantity: qty,
              reason: v.reason,
              batchId: v.batchId || undefined,
              batchNumber: qty > 0 ? v.batchNumber || undefined : undefined,
              expiryDate: qty > 0 ? v.expiryDate || undefined : undefined,
              allowNegative: negative,
            };
    try {
      await mutation.mutateAsync(body);
      toast.success(t('inventory.saved'));
      onClose();
    } catch (e) {
      setServerError(te(e));
    }
  });

  return (
    <Modal title={t(titleKey)} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {product ? (
          <div className="flex items-center gap-3 rounded-xl bg-sky-50 p-3">
            <ProductThumb imageId={product.imageId} className="size-11" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{product.name}</p>
              <p className="text-xs text-brand-muted">
                {product.sku} · {t('inventory.current')}: {f.num(product.stockQuantity)} {t(`unit.${product.unit}`)}
              </p>
            </div>
            {!productId && (
              <button type="button" className="btn-ghost !py-1.5" onClick={() => setPicked(null)}>
                {t('inventory.change')}
              </button>
            )}
          </div>
        ) : (
          <ProductPicker onPick={setPicked} />
        )}

        <Field id="sm-quantity" label={t(kind === 'adjust' ? 'inventory.f.adjustQty' : 'inventory.f.quantity')} error={errors.quantity?.message} hint={kind === 'adjust' ? t('inventory.f.adjustHint') : undefined}>
          <input id="sm-quantity" inputMode="numeric" className="input" aria-invalid={!!errors.quantity} {...register('quantity')} />
        </Field>

        {after !== null && n !== 0 && (
          <p className={`text-sm ${after < 0 ? 'font-medium text-red-700' : 'text-brand-muted'}`} aria-live="polite">
            {t('inventory.after')}: {f.num(after)}
            {after < 0 && ` — ${t('inventory.wouldGoNegative')}`}
          </p>
        )}

        {addsStock && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="sm-batch" label={t('inventory.f.batchNumber')} error={errors.batchNumber?.message}>
              <input id="sm-batch" className="input" {...register('batchNumber')} />
            </Field>
            <Field id="sm-expiry" label={t('inventory.f.expiryDate')} error={errors.expiryDate?.message}>
              <input id="sm-expiry" type="date" className="input" {...register('expiryDate')} />
            </Field>
            {kind === 'in' && (
              <Field id="sm-cost" label={t('inventory.f.unitCost')} error={errors.unitCost?.message}>
                <input id="sm-cost" inputMode="decimal" className="input" {...register('unitCost')} />
              </Field>
            )}
          </div>
        )}

        {removesStock && (
          <Field id="sm-batchid" label={t('inventory.f.batch')} hint={t('inventory.f.batchHint')}>
            <select id="sm-batchid" className="input" {...register('batchId')}>
              <option value="">{t('inventory.autoFefo')}</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber} · {b.expiryDate ? f.day(b.expiryDate) : t('inventory.noExpiry')} · {f.num(b.quantityRemaining)}
                </option>
              ))}
            </select>
          </Field>
        )}

        {kind !== 'in' && (
          <Field id="sm-reason" label={t('inventory.f.reason')} error={errors.reason?.message}>
            <select id="sm-reason" className="input" aria-invalid={!!errors.reason} {...register('reason')}>
              <option value="">{t('common.select')}</option>
              {REASONS[kind].map((r) => (
                <option key={r} value={r}>
                  {t(`reason.${r}` as 'reason.other')}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field id="sm-note" label={t('inventory.f.note')} error={errors.note?.message}>
          <textarea id="sm-note" rows={2} className="input" {...register('note')} />
        </Field>

        {canNegative && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 size-4 accent-sky-600" {...register('allowNegative')} />
            <span>
              {t('inventory.allowNegative')}
              {allowNeg && <span className="block text-xs text-amber-700">{t('inventory.allowNegativeWarn')}</span>}
            </span>
          </label>
        )}

        {serverError && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {serverError}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost border border-slate-200" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn-primary" disabled={isSubmitting || !product}>
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t(isSubmitting ? 'common.saving' : 'common.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
