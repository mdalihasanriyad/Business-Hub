import { useMemo, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { Field } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/Toast';
import { ProductThumb } from '../../components/ui';
import { useI18n } from '../../i18n/I18nProvider';
import { useSettingsValue } from '../../services/settings';
import { compressImage } from '../../lib/image';
import { fromPoisha, toPoisha } from '../../lib/money';
import { uploadProductImage, useProductFacets, useSaveProduct } from '../../services/catalog';
import { UNITS, type Product } from '../../types/catalog';
import { productSchema, type ProductFormValues } from './schemas';

export function ProductFormModal({ product, onClose }: { product?: Product; onClose: () => void }) {
  const { t, te } = useI18n();
  const toast = useToast();
  const settings = useSettingsValue();
  const isEdit = !!product;
  const facets = useProductFacets();
  const save = useSaveProduct();
  const schema = useMemo(() => productSchema(t), [t]);
  const [imageId, setImageId] = useState<string | null>(product?.imageId ?? null);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgError, setImgError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: product?.name ?? '',
      sku: product?.sku ?? '',
      barcode: product?.barcode ?? '',
      category: product?.category ?? '',
      brand: product?.brand ?? '',
      supplier: product?.supplier ?? '',
      description: product?.description ?? '',
      purchasePrice: product ? fromPoisha(product.purchasePrice) : '',
      sellingPrice: product ? fromPoisha(product.sellingPrice) : '',
      discount: product ? fromPoisha(product.discount) : '0',
      minStockLevel: String(product?.minStockLevel ?? settings.stock.defaultMinStock),
      unit: product?.unit ?? 'pcs',
      status: product?.status ?? 'active',
      openingStock: '0',
      batchNumber: '',
      expiryDate: '',
    },
  });

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImgBusy(true);
    setImgError(null);
    try {
      setImageId((await uploadProductImage(await compressImage(file))).imageId);
    } catch (err) {
      setImgError(te(err));
    } finally {
      setImgBusy(false);
    }
  };

  const onSubmit = handleSubmit(async (v) => {
    setServerError(null);
    const base = {
      name: v.name,
      sku: v.sku,
      barcode: v.barcode || undefined,
      category: v.category,
      brand: v.brand,
      supplier: v.supplier,
      description: v.description,
      imageId,
      purchasePrice: toPoisha(v.purchasePrice),
      sellingPrice: toPoisha(v.sellingPrice),
      discount: v.discount ? toPoisha(v.discount) : 0,
      minStockLevel: Number(v.minStockLevel),
      unit: v.unit,
      status: v.status,
    };
    const body = isEdit
      ? base
      : { ...base, openingStock: Number(v.openingStock), batchNumber: v.batchNumber || undefined, expiryDate: v.expiryDate || undefined };
    try {
      await save.mutateAsync({ id: product?.id, body });
      toast.success(t(isEdit ? 'products.updated' : 'products.created'));
      onClose();
    } catch (err) {
      setServerError(te(err));
    }
  });

  const text = (id: keyof ProductFormValues, label: string, extra: { type?: string; list?: string; inputMode?: 'decimal' | 'numeric'; hint?: string } = {}) => (
    <Field id={`pf-${id}`} label={label} error={errors[id]?.message} hint={extra.hint}>
      <input
        id={`pf-${id}`}
        type={extra.type ?? 'text'}
        list={extra.list}
        inputMode={extra.inputMode}
        className="input"
        aria-invalid={!!errors[id]}
        aria-describedby={errors[id] ? `pf-${id}-error` : extra.hint ? `pf-${id}-hint` : undefined}
        {...register(id)}
      />
    </Field>
  );

  return (
    <Modal title={t(isEdit ? 'products.edit' : 'products.add')} onClose={onClose} wide>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <div className="flex items-center gap-4">
          <ProductThumb imageId={imageId} className="size-20" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap gap-2">
              <label className="btn-ghost cursor-pointer border border-slate-200">
                {imgBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
                {t(imageId ? 'products.image.replace' : 'products.image.choose')}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={onFile} disabled={imgBusy} />
              </label>
              {imageId && (
                <button type="button" className="btn-ghost" onClick={() => setImageId(null)}>
                  <Trash2 className="size-4" aria-hidden />
                  {t('products.image.remove')}
                </button>
              )}
            </div>
            <p className="text-xs text-brand-muted">{t('products.image.hint')}</p>
            {imgError && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {imgError}
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{text('name', t('products.f.name'))}</div>
          {text('sku', t('products.f.sku'))}
          {text('barcode', t('products.f.barcode'))}
          {text('category', t('products.f.category'), { list: 'pf-categories' })}
          {text('brand', t('products.f.brand'), { list: 'pf-brands' })}
          {text('purchasePrice', t('products.f.purchasePrice'), { inputMode: 'decimal' })}
          {text('sellingPrice', t('products.f.sellingPrice'), { inputMode: 'decimal' })}
          {text('discount', t('products.f.discount'), { inputMode: 'decimal', hint: t('products.f.discountHint') })}
          {text('minStockLevel', t('products.f.minStock'), { inputMode: 'numeric' })}
          <Field id="pf-unit" label={t('products.f.unit')}>
            <select id="pf-unit" className="input" {...register('unit')}>
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {t(`unit.${u}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field id="pf-status" label={t('products.f.status')}>
            <select id="pf-status" className="input" {...register('status')}>
              <option value="active">{t('status.active')}</option>
              <option value="inactive">{t('status.inactive')}</option>
              <option value="archived">{t('status.archived')}</option>
            </select>
          </Field>
          <div className="sm:col-span-2">{text('supplier', t('products.f.supplier'))}</div>
          <div className="sm:col-span-2">
            <Field id="pf-description" label={t('products.f.description')} error={errors.description?.message}>
              <textarea id="pf-description" rows={3} className="input" {...register('description')} />
            </Field>
          </div>
        </div>

        {isEdit ? (
          <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">{t('products.stockEditHint')}</p>
        ) : (
          <fieldset className="space-y-3 rounded-2xl border border-slate-100 p-4">
            <legend className="px-1 text-sm font-semibold">{t('products.openingStock')}</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              {text('openingStock', t('products.f.stock'), { inputMode: 'numeric' })}
              {text('batchNumber', t('products.f.batch'))}
              {text('expiryDate', t('products.f.expiry'), { type: 'date' })}
            </div>
          </fieldset>
        )}

        <datalist id="pf-categories">{facets.data?.categories.map((c) => <option key={c} value={c} />)}</datalist>
        <datalist id="pf-brands">{facets.data?.brands.map((b) => <option key={b} value={b} />)}</datalist>

        {serverError && (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">
            {serverError}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost border border-slate-200" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn-primary" disabled={isSubmitting || imgBusy}>
            {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t(isSubmitting ? 'common.saving' : 'common.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
