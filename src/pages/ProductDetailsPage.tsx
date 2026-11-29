import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Share2, SlidersHorizontal } from 'lucide-react';
import { TxTable } from '../components/TxTable';
import { Badge, EmptyState, ExpiryBadge, ListSkeleton, ProductThumb, StockBadge } from '../components/ui';
import { ProductFormModal } from '../features/catalog/ProductFormModal';
import { StockModal } from '../features/catalog/StockModal';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { ApiError } from '../lib/errors';
import { useProduct } from '../services/catalog';
import type { StockKind } from '../types/catalog';
import { NotFoundPage } from './StatusPages';

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-brand-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children || '—'}</dd>
    </div>
  );
}

export default function ProductDetailsPage() {
  const { id } = useParams();
  const { t, te } = useI18n();
  const f = useFormat();
  const q = useProduct(id);
  const [edit, setEdit] = useState(false);
  const [stock, setStock] = useState<StockKind | null>(null);

  if (q.isPending) return <ListSkeleton rows={4} />;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.status === 404) return <NotFoundPage />;
    return <p role="alert" className="text-sm text-red-700">{te(q.error)}</p>;
  }
  const { product: p, batches, transactions } = q.data;
  const unit = t(`unit.${p.unit}`);
  const marginPct = p.sellingPrice > 0 ? Math.round(((p.sellingPrice - p.discount - p.purchasePrice) / p.sellingPrice) * 100) : 0;
  const archived = p.status === 'archived';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link to="/products" className="btn-ghost !px-0"><ArrowLeft className="size-4" aria-hidden />{t('products.title')}</Link>

      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <ProductThumb imageId={p.imageId} className="size-24" />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold">{p.name}</h1>
            <p className="mt-1 text-sm text-brand-muted">{p.sku}{p.barcode && ` · ${p.barcode}`}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <StockBadge p={p} />
              <Badge tone={p.status === 'active' ? 'good' : 'neutral'}>{t(`status.${p.status}`)}</Badge>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={`/social/new?productId=${p.id}`} className="btn-ghost border border-slate-200"><Share2 className="size-4" aria-hidden />{t('social.shareProduct')}</Link>
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setEdit(true)}>
              <Pencil className="size-4" aria-hidden />{t('common.edit')}
            </button>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
          <Info label={t('inventory.current')}>{f.num(p.stockQuantity)} {unit}</Info>
          <Info label={t('products.f.minStock')}>{f.num(p.minStockLevel)} {unit}</Info>
          <Info label={t('products.f.purchasePrice')}>{f.money(p.purchasePrice)}</Info>
          <Info label={t('products.f.sellingPrice')}>{f.money(p.sellingPrice)}</Info>
          <Info label={t('products.f.discount')}>{p.discount > 0 ? f.money(p.discount) : ''}</Info>
          <Info label={t('products.margin')}>{p.sellingPrice > 0 ? `${f.num(marginPct)}%` : ''}</Info>
          <Info label={t('products.f.category')}>{p.category}</Info>
          <Info label={t('products.f.brand')}>{p.brand}</Info>
          <Info label={t('products.f.supplier')}>{p.supplier}</Info>
          <Info label={t('products.f.expiry')}>{p.nearestExpiry ? f.day(p.nearestExpiry) : ''}</Info>
        </dl>
        {p.description && <p className="mt-5 whitespace-pre-line border-t border-slate-100 pt-4 text-sm text-slate-700">{p.description}</p>}
      </section>

      {!archived && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => setStock('in')}><ArrowDown className="size-4" aria-hidden />{t('inventory.stockIn')}</button>
          <button type="button" className="btn-ghost border border-slate-200" onClick={() => setStock('out')}><ArrowUp className="size-4" aria-hidden />{t('inventory.stockOut')}</button>
          <button type="button" className="btn-ghost border border-slate-200" onClick={() => setStock('adjust')}><SlidersHorizontal className="size-4" aria-hidden />{t('inventory.adjust')}</button>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('inventory.tab.batches')}</h2>
        {batches.length === 0 ? (
          <EmptyState text={t('inventory.noBatches')} />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('inventory.f.batchNumber')}</th>
                  <th className="px-4 py-3 font-medium">{t('inventory.f.expiryDate')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('inventory.remaining')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-medium">{b.batchNumber === 'UNALLOCATED' ? t('inventory.unallocated') : b.batchNumber}</td>
                    <td className="px-4 py-3">
                      {b.expiryDate ? <span className="inline-flex flex-wrap items-center gap-1.5">{f.day(b.expiryDate)}<ExpiryBadge days={b.daysLeft} /></span> : <span className="text-brand-muted">{t('inventory.noExpiry')}</span>}
                    </td>
                    <td className={`px-4 py-3 text-right font-semibold ${b.quantityRemaining < 0 ? 'text-red-700' : ''}`}>{f.num(b.quantityRemaining)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t('inventory.history')}</h2>
        <TxTable items={transactions} showProduct={false} />
      </section>

      {edit && <ProductFormModal product={p} onClose={() => setEdit(false)} />}
      {stock && <StockModal kind={stock} productId={p.id} onClose={() => setStock(null)} />}
    </div>
  );
}
