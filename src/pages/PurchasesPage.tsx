import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, Plus, Printer, Search, X } from 'lucide-react';
import { EmptyState, ListSkeleton, PayStatusBadge, PurchaseStatusBadge } from '../components/ui';
import { Pagination } from '../components/Pagination';
import { Sel } from '../components/Sel';
import { useDebounced } from '../hooks/useDebounced';
import { useI18n } from '../i18n/I18nProvider';
import { useFormat } from '../lib/format';
import { usePurchases } from '../services/purchasing';
import { PURCHASE_STATUSES, type Purchase, type PurchaseFilters } from '../types/purchasing';

type Facets = Pick<PurchaseFilters, 'status' | 'paymentStatus' | 'from' | 'to' | 'sort' | 'dir'>;
const INITIAL: Facets = { status: '', paymentStatus: '', from: '', to: '', sort: 'createdAt', dir: 'desc' };
const SORTS: PurchaseFilters['sort'][] = ['createdAt', 'purchaseDate', 'total', 'purchaseNo'];

export default function PurchasesPage() {
  const { t, te } = useI18n();
  const f = useFormat();
  const [sp, setSp] = useSearchParams();
  const supplierId = sp.get('supplierId') ?? undefined;
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [facetState, setFacetState] = useState<Facets>(INITIAL);
  const [page, setPage] = useState(1);
  const list = usePurchases({ ...facetState, q, supplierId, page, pageSize: 20 });
  const set = <K extends keyof Facets>(k: K, v: Facets[K]) => {
    setFacetState((s) => ({ ...s, [k]: v }));
    setPage(1);
  };
  const filtered = q !== '' || !!supplierId || JSON.stringify(facetState) !== JSON.stringify(INITIAL);

  const actions = (p: Purchase) => (
    <div className="flex items-center justify-end gap-1">
      <Link to={`/purchases/${p.id}`} className="btn-ghost !p-2" aria-label={`${t('common.details')}: ${p.purchaseNo}`}><Eye className="size-4" aria-hidden /></Link>
      <Link to={`/purchases/${p.id}/invoice`} className="btn-ghost !p-2" aria-label={`${t('purchases.printInvoice')}: ${p.purchaseNo}`}><Printer className="size-4" aria-hidden /></Link>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('purchases.title')}</h1>
        <Link to={supplierId ? `/purchases/new?supplierId=${supplierId}` : '/purchases/new'} className="btn-primary"><Plus className="size-4" aria-hidden />{t('purchases.add')}</Link>
      </div>

      <section className="card space-y-3 p-4" aria-label={t('common.filters')}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <input className="input pl-10" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t('purchases.searchPlaceholder')} aria-label={t('common.search')} />
        </div>
        {supplierId && (
          <button type="button" className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-900" onClick={() => setSp({})}>
            {t('purchases.filteredBySupplier')} <X className="size-3" aria-hidden />
          </button>
        )}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <Sel label={t('common.status')} value={facetState.status ?? ''} onChange={(v) => set('status', v as Facets['status'])}>
            <option value="">{t('common.all')}</option>
            {PURCHASE_STATUSES.map((s) => <option key={s} value={s}>{t(`purstatus.${s}`)}</option>)}
          </Sel>
          <Sel label={t('orders.payment')} value={facetState.paymentStatus ?? ''} onChange={(v) => set('paymentStatus', v as Facets['paymentStatus'])}>
            <option value="">{t('common.all')}</option>
            {(['unpaid', 'partial', 'paid'] as const).map((s) => <option key={s} value={s}>{t(`pstatus.${s}`)}</option>)}
          </Sel>
          <label className="block text-xs font-medium text-brand-muted">{t('common.from')}<input type="date" className="input mt-1" value={facetState.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="block text-xs font-medium text-brand-muted">{t('common.to')}<input type="date" className="input mt-1" value={facetState.to} onChange={(e) => set('to', e.target.value)} /></label>
          <Sel label={t('common.sortBy')} value={facetState.sort} onChange={(v) => set('sort', v as Facets['sort'])}>
            {SORTS.map((s) => <option key={s} value={s}>{t(`purchases.sort.${s}`)}</option>)}
          </Sel>
          <Sel label={t('common.order')} value={facetState.dir} onChange={(v) => set('dir', v as Facets['dir'])}>
            <option value="asc">{t('common.asc')}</option>
            <option value="desc">{t('common.desc')}</option>
          </Sel>
        </div>
        {filtered && <button type="button" className="btn-ghost" onClick={() => { setSearch(''); setFacetState(INITIAL); setSp({}); setPage(1); }}>{t('common.clearFilters')}</button>}
      </section>

      {list.isPending ? <ListSkeleton /> : list.isError ? (
        <div className="card flex items-center justify-between gap-3 p-4 text-sm">
          <span className="text-red-700">{te(list.error)}</span>
          <button type="button" className="btn-primary" onClick={() => void list.refetch()}>{t('common.retry')}</button>
        </div>
      ) : list.data.items.length === 0 ? <EmptyState text={filtered ? t('common.noResults') : t('purchases.empty')} /> : (
        <div className={list.isPlaceholderData ? 'opacity-60 transition' : 'transition'}>
          <ul className="space-y-3 md:hidden">
            {list.data.items.map((p) => (
              <li key={p.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/purchases/${p.id}`} className="font-semibold text-sky-800 hover:underline">{p.purchaseNo}</Link>
                    <p className="truncate text-sm">{p.supplier.name}</p>
                    <p className="text-xs text-brand-muted">{f.day(p.purchaseDate)}{p.invoiceNo && ` · ${p.invoiceNo}`}</p>
                  </div>
                  {actions(p)}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex gap-1.5"><PurchaseStatusBadge status={p.status} /><PayStatusBadge status={p.paymentStatus} /></span>
                  <span className="font-semibold">{f.money(p.total)}</span>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-100 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-sky-50/60 text-xs text-brand-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('purchases.no')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.date')}</th>
                  <th className="px-4 py-3 font-medium">{t('purchases.f.supplier')}</th>
                  <th className="px-4 py-3 font-medium">{t('common.status')}</th>
                  <th className="px-4 py-3 font-medium">{t('orders.payment')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('orders.total')}</th>
                  <th className="px-4 py-3"><span className="sr-only">{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data.items.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap px-4 py-3"><Link to={`/purchases/${p.id}`} className="font-medium text-sky-800 hover:underline">{p.purchaseNo}</Link>{p.invoiceNo && <span className="block text-xs text-brand-muted">{p.invoiceNo}</span>}</td>
                    <td className="whitespace-nowrap px-4 py-3">{f.day(p.purchaseDate)}</td>
                    <td className="px-4 py-3">{p.supplier.name}</td>
                    <td className="px-4 py-3"><PurchaseStatusBadge status={p.status} /></td>
                    <td className="px-4 py-3"><PayStatusBadge status={p.paymentStatus} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{f.money(p.total)}</td>
                    <td className="px-4 py-3">{actions(p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4"><Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /></div>
        </div>
      )}
    </div>
  );
}
