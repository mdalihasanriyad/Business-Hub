import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Eye, Pencil, Plus, Search } from 'lucide-react';
import { EmptyState, ExpiryCell, ListSkeleton, ProductThumb, StockBadge, Badge } from '../components/ui';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { Sel } from '../components/Sel';
import { useToast } from '../components/Toast';
import { useAuth } from '../features/auth/AuthContext';
import { ProductFormModal } from '../features/catalog/ProductFormModal';
import { useDebounced } from '../hooks/useDebounced';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { useArchiveProduct, useProductFacets, useProducts } from '../services/catalog';
import { useSettingsValue } from '../services/settings';
import type { Product, ProductFilters } from '../types/catalog';

type Facets = Pick<ProductFilters, 'category' | 'brand' | 'status' | 'stock' | 'expiry' | 'sort' | 'dir'>;
const INITIAL: Facets = { category: '', brand: '', status: '', stock: '', expiry: '', sort: 'createdAt', dir: 'desc' };
const SORTS: ProductFilters['sort'][] = ['createdAt', 'name', 'sku', 'sellingPrice', 'stockQuantity', 'nearestExpiry'];

export default function ProductsPage() {
  const { t, te } = useI18n();
  const f = useFormat();
  const toast = useToast();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [facetState, setFacetState] = useState<Facets>(INITIAL);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [archiving, setArchiving] = useState<Product | null>(null);
  const facets = useProductFacets();
  const archive = useArchiveProduct();
  const { stock: stockSettings } = useSettingsValue();

  const list = useProducts({ ...facetState, q, page, pageSize: 20, days: stockSettings.expiryAlertDays });
  const set = <K extends keyof Facets>(k: K, v: Facets[K]) => {
    setFacetState((s) => ({ ...s, [k]: v }));
    setPage(1);
  };
  const filtered = q !== '' || JSON.stringify(facetState) !== JSON.stringify(INITIAL);
  const isAdmin = user?.role === 'admin';

  const price = (p: Product) =>
    p.discount > 0 ? (
      <>
        <span className="font-semibold">{f.money(p.sellingPrice - p.discount)}</span>
        <span className="ml-1.5 text-xs text-brand-muted line-through">{f.money(p.sellingPrice)}</span>
      </>
    ) : (
      <span className="font-semibold">{f.money(p.sellingPrice)}</span>
    );

  const actions = (p: Product) => (
    <div className="flex items-center justify-end gap-1">
      <Link to={`/products/${p.id}`} className="btn-ghost !p-2" aria-label={`${t('common.details')}: ${p.name}`}>
        <Eye className="size-4" aria-hidden />
      </Link>
      <button type="button" className="btn-ghost !p-2" aria-label={`${t('common.edit')}: ${p.name}`} onClick={() => setEditing(p)}>
        <Pencil className="size-4" aria-hidden />
      </button>
      {isAdmin && p.status !== 'archived' && (
        <button type="button" className="btn-ghost !p-2 hover:!text-red-700" aria-label={`${t('products.archive')}: ${p.name}`} onClick={() => setArchiving(p)}>
          <Archive className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );

  const statusBadge = (p: Product) => <Badge tone={p.status === 'active' ? 'good' : 'neutral'}>{t(`status.${p.status}`)}</Badge>;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('products.title')}</h1>
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden />
          {t('products.add')}
        </button>
      </div>

      <section className="card space-y-3 p-4" aria-label={t('common.filters')}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-10" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('products.searchPlaceholder')} aria-label={t('common.search')} />
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
          <Sel label={t('products.f.category')} value={facetState.category ?? ''} onChange={(v) => set('category', v)}>
            <option value="">{t('common.all')}</option>
            {facets.data?.categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </Sel>
          <Sel label={t('products.f.brand')} value={facetState.brand ?? ''} onChange={(v) => set('brand', v)}>
            <option value="">{t('common.all')}</option>
            {facets.data?.brands.map((b) => <option key={b} value={b}>{b}</option>)}
          </Sel>
          <Sel label={t('products.f.status')} value={facetState.status ?? ''} onChange={(v) => set('status', v as Facets['status'])}>
            <option value="">{t('common.all')}</option>
            <option value="active">{t('status.active')}</option>
            <option value="inactive">{t('status.inactive')}</option>
            <option value="archived">{t('status.archived')}</option>
          </Sel>
          <Sel label={t('products.f.stock')} value={facetState.stock ?? ''} onChange={(v) => set('stock', v as Facets['stock'])}>
            <option value="">{t('common.all')}</option>
            <option value="in">{t('products.stockFilter.in')}</option>
            <option value="low">{t('products.stockFilter.low')}</option>
            <option value="out">{t('products.stockFilter.out')}</option>
          </Sel>
          <Sel label={t('products.f.expiry')} value={facetState.expiry ?? ''} onChange={(v) => set('expiry', v as Facets['expiry'])}>
            <option value="">{t('common.all')}</option>
            <option value="soon">{t('products.expiryFilter.soon')}</option>
            <option value="expired">{t('products.expiryFilter.expired')}</option>
          </Sel>
          <Sel label={t('common.sortBy')} value={facetState.sort} onChange={(v) => set('sort', v as Facets['sort'])}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`products.sort.${s}`)}</option>)}
          </Sel>
          <Sel label={t('common.order')} value={facetState.dir} onChange={(v) => set('dir', v as Facets['dir'])}>
            <option value="asc">{t('common.asc')}</option>
            <option value="desc">{t('common.desc')}</option>
          </Sel>
        </div>
        {filtered && (
          <button type="button" className="btn-ghost" onClick={() => { setSearch(''); setFacetState(INITIAL); setPage(1); }}>
            {t('common.clearFilters')}
          </button>
        )}
      </section>

      {list.isPending ? (
        <ListSkeleton />
      ) : list.isError ? (
        <div className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-red-700">{te(list.error)}</span>
          <button type="button" className="btn-primary" onClick={() => void list.refetch()}>{t('common.retry')}</button>
        </div>
      ) : list.data.items.length === 0 ? (
        <EmptyState text={filtered ? t('common.noResults') : t('products.empty')} />
      ) : (
        <div className={list.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <ul className="space-y-3 md:hidden">
            {list.data.items.map((p) => (
              <li key={p.id} className="card p-4">
                <div className="flex items-start gap-3">
                  <ProductThumb imageId={p.imageId} />
                  <div className="min-w-0 flex-1">
                    <Link to={`/products/${p.id}`} className="block truncate font-semibold hover:underline">{p.name}</Link>
                    <p className="text-xs text-brand-muted">{p.sku}{p.brand && ` · ${p.brand}`}</p>
                    <p className="mt-1 text-sm">{price(p)}</p>
                  </div>
                  {actions(p)}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                  <span>{f.num(p.stockQuantity)} {t(`unit.${p.unit}`)}</span>
                  <StockBadge p={p} />
                  {statusBadge(p)}
                  <ExpiryCell iso={p.nearestExpiry} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-100 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('products.f.name')}</th>
                  <th className="px-4 py-3 font-medium">{t('products.f.category')}</th>
                  <th className="px-4 py-3 font-medium">{t('products.f.sellingPrice')}</th>
                  <th className="px-4 py-3 font-medium">{t('products.f.stock')}</th>
                  <th className="px-4 py-3 font-medium">{t('products.f.expiry')}</th>
                  <th className="px-4 py-3 font-medium">{t('products.f.status')}</th>
                  <th className="px-4 py-3"><span className="sr-only">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <ProductThumb imageId={p.imageId} className="size-10" />
                        <div className="min-w-0">
                          <Link to={`/products/${p.id}`} className="block truncate font-medium hover:underline">{p.name}</Link>
                          <span className="text-xs text-brand-muted">{p.sku}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">{p.category || '—'}<span className="block text-xs text-brand-muted">{p.brand}</span></td>
                    <td className="whitespace-nowrap px-4 py-3">{price(p)}</td>
                    <td className="px-4 py-3">
                      <span className="mr-2">{f.num(p.stockQuantity)} {t(`unit.${p.unit}`)}</span>
                      <StockBadge p={p} />
                    </td>
                    <td className="px-4 py-3"><ExpiryCell iso={p.nearestExpiry} /></td>
                    <td className="px-4 py-3">{statusBadge(p)}</td>
                    <td className="px-4 py-3">{actions(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />
          </div>
        </div>
      )}

      {editing && <ProductFormModal product={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      {archiving && (
        <Modal title={t('products.archive')} onClose={() => setArchiving(null)}>
          <p className="text-sm">{t('products.archiveConfirm', { name: archiving.name })}</p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost border border-slate-200" onClick={() => setArchiving(null)}>{t('common.cancel')}</button>
            <button
              type="button"
              className="btn-primary !bg-red-600 !text-white hover:!bg-red-700"
              disabled={archive.isPending}
              onClick={async () => {
                try {
                  await archive.mutateAsync(archiving.id);
                  toast.success(t('products.archived'));
                  setArchiving(null);
                } catch (e) {
                  toast.error(te(e));
                }
              }}
            >
              {t('products.archive')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
